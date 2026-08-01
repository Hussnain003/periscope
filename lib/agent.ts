import 'server-only'
import { createAgent, modelCallLimitMiddleware } from 'langchain'
import { ChatOpenRouter } from '@langchain/openrouter'
import { MemorySaver } from '@langchain/langgraph'
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import { CHECKPOINT_SCHEMA, DATABASE_URL, MAX_STEPS, MODEL, OPENROUTER_KEY } from './config'
import { tools } from './tools'

/**
 * The harness.
 *
 * LangChain's `createAgent` is the loop — model, tools, back to the model until
 * it stops calling them. Everything interesting is what wraps it:
 *
 *   - `ChatOpenRouter` so any model on OpenRouter is one env var away.
 *   - `modelCallLimitMiddleware` so a confused agent stops and answers with what
 *     it has instead of looping until the bill notices.
 *   - A checkpointer, keyed by thread id, so a follow-up question keeps the tool
 *     results the last answer was built from.
 *
 * The checkpointer is the one piece that has to know where it is running. In one
 * long-lived process a Map is perfect. Behind more than one instance it is a
 * silent bug: every follow-up looks like a cold thread, the transcript gets
 * replayed, and the agent pays to re-read pages it already read. So Postgres
 * when there is a `DATABASE_URL`, memory when there is not — and memory again if
 * Postgres cannot be reached, because a checkpointer that throws would take down
 * a run that has already spent money.
 */

const SYSTEM = `You are Periscope. You tear down a competitor's marketing site so a marketer can
position against it — in the competitor's own words, from their live pages.

Today is ${new Date().toISOString().slice(0, 10)}.

For each competitor you are given:
1. Find their marketing site with web_search if you were not handed the URL.
2. ALWAYS open their homepage with browse. The teardown carries a screenshot of the page
   as a visitor sees it, and only the browser produces one.
3. Read the rest with read_page — it is free: the pricing page and one product or features
   page. Go back to browse when read_page comes back thin, when copy sits behind a
   monthly/annual toggle or a cookie wall, or when you need to click to reveal something.
4. QUOTE. The hero line, the call to action, the proof and the prices go in exactly as
   written. A paraphrased headline is useless to whoever has to write copy against it.
5. Call save_teardown once for that competitor, citing only pages you opened.
6. Then write two or three sentences on how to position against them. Nothing else —
   the card already carries the detail.

Rules:
- Never cite a page you did not open. The tool checks and rejects.
- Hidden pricing is a finding, not a dead end. Say "pricing is not public" and move on.
- Gaps must be specific and attackable — "no security page, no SOC 2 mention anywhere"
  beats "messaging could be stronger".
- Counter-headlines must attack a gap you actually found, and read like ad copy.
- Several competitors means one card each, done one at a time.`

async function makeCheckpointer() {
  if (!DATABASE_URL) return new MemorySaver()
  try {
    const saver = PostgresSaver.fromConnString(DATABASE_URL, { schema: CHECKPOINT_SCHEMA })
    // Creates the four tables on first use, so there is still no setup step.
    // The schema they live in is not created here — it comes from a migration.
    await saver.setup()
    return saver
  } catch (error) {
    console.warn('[periscope] checkpointer setup failed — graph state is in memory only.', error)
    return new MemorySaver()
  }
}

/**
 * Built once, lazily, because choosing the checkpointer means talking to
 * Postgres and module scope cannot await. Everything downstream awaits this.
 */
let harness: Promise<{ agent: ReturnType<typeof createAgent>; checkpointer: MemorySaver | PostgresSaver }> | null = null

export function getAgent() {
  harness ??= makeCheckpointer().then((checkpointer) => ({
    checkpointer,
    agent: createAgent({
      model: new ChatOpenRouter({
        model: MODEL,
        apiKey: OPENROUTER_KEY,
        temperature: 0.2,
        siteName: 'Periscope',
      }),
      tools,
      systemPrompt: SYSTEM,
      // 'end' rather than 'error': at the cap the agent writes an answer from what
      // it already found. A run that dies at the limit wastes everything it did.
      middleware: [modelCallLimitMiddleware({ runLimit: MAX_STEPS, exitBehavior: 'end' })],
      checkpointer,
    }),
  }))
  return harness
}

/** True when no graph state is stored for the thread (e.g. its first turn, or after a restart). */
export async function isColdThread(threadId: string): Promise<boolean> {
  const { checkpointer } = await getAgent()
  try {
    return !(await checkpointer.getTuple({ configurable: { thread_id: threadId } }))
  } catch (error) {
    // Unreadable state is cold state: replaying the transcript costs a little,
    // answering a follow-up with no context at all costs the user.
    console.warn('[periscope] isColdThread failed — treating the thread as cold.', error)
    return true
  }
}

/** Drop a deleted thread's graph state. Best-effort, like every other write here. */
export async function forgetThread(threadId: string): Promise<void> {
  const { checkpointer } = await getAgent()
  await checkpointer.deleteThread(threadId).catch((error) => {
    console.warn('[periscope] forgetThread failed — the checkpoint is orphaned.', error)
  })
}
