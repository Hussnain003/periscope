import { after, type NextRequest } from 'next/server'
import { getAgent, isColdThread } from '@/lib/agent'
import { closeSession, peekSession } from '@/lib/browser/session'
import {
  BROWSER_USD_PER_SECOND,
  RECURSION_LIMIT,
  RUN_TIMEOUT_MS,
  SERPER_USD_PER_QUERY,
} from '@/lib/config'
import { emptyLedger, type Ledger, type Shot, type StreamEvent, type Teardown, type ToolEvent } from '@/lib/events'
import { listMessages, saveMessage, titleFromFirstMessage } from '@/lib/db'
import { modelRates } from '@/lib/pricing'

export const runtime = 'nodejs'
export const maxDuration = 300

/**
 * One turn of the conversation, streamed.
 *
 * The agent loop emits three kinds of thing and the UI wants all of them, so
 * the graph is streamed in three modes at once:
 *
 *   messages — the model's tokens, as they are produced
 *   tools    — tool started / finished, which become the cards in the transcript
 *   custom   — whatever a tool chose to say mid-call: the live browser URL, a
 *              screenshot, an escalation notice, money spent
 *
 * Everything is re-shaped into one flat `StreamEvent` union (lib/events.ts) so
 * the client has exactly one thing to switch on.
 */

/**
 * LangChain's tool-start callback hands the arguments over as the JSON string
 * the model produced, not as an object. Parsing it here is what lets a card say
 * "Opened news.ycombinator.com" instead of just naming the tool.
 */
function argsOf(input: unknown): Record<string, unknown> {
  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { input }
    } catch {
      return { input }
    }
  }
  return (input ?? {}) as Record<string, unknown>
}

function previewOf(output: unknown): string {
  const text =
    typeof output === 'string'
      ? output
      : typeof (output as { content?: unknown })?.content === 'string'
        ? ((output as { content: string }).content)
        : JSON.stringify(output ?? '')
  return text.replace(/\s+/g, ' ').slice(0, 400)
}

export async function POST(req: NextRequest) {
  const { threadId, message } = (await req.json()) as { threadId?: string; message?: string }
  if (!threadId || !message?.trim()) {
    return Response.json({ error: 'threadId and message are required' }, { status: 400 })
  }

  // The run is over when this response is, so the browser goes with it. The idle
  // reaper cannot be the only thing holding this line: it is a `setTimeout` that
  // needs the process to still be running 90 seconds later, and a host that
  // freezes an instance once its response is done will never fire it. `after`
  // is the one hook that is guaranteed to run while the instance is still up.
  after(async () => {
    if (peekSession(threadId)) await closeSession(threadId)
  })

  await titleFromFirstMessage(threadId, message)
  await saveMessage(threadId, 'user', message)

  // A restart empties the in-process checkpointer while the transcript survives
  // in Postgres. Replaying the stored turns keeps a follow-up question making
  // sense — the tool results are gone, but the conversation is not.
  const history = (await isColdThread(threadId))
    ? (await listMessages(threadId)).slice(0, -1).map((m) => ({ role: m.role, content: m.content }))
    : []

  const rates = await modelRates()
  const ledger: Ledger = emptyLedger()
  const started = new Map<string, { at: number; args: Record<string, unknown> }>()
  const tools: NonNullable<Parameters<typeof saveMessage>[3]>['tools'] = []
  const shots: Shot[] = []
  const teardowns: Teardown[] = []
  let answer = ''

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true
      const send = (event: StreamEvent) => {
        if (!open) return
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      }
      const price = () => {
        ledger.usd =
          ledger.inputTokens * rates.prompt +
          ledger.outputTokens * rates.completion +
          ledger.searches * SERPER_USD_PER_QUERY +
          ledger.browserSeconds * BROWSER_USD_PER_SECOND
        send({ type: 'ledger', ledger: { ...ledger } })
      }

      // The run ends when the client goes away or the clock runs out, whichever
      // comes first. Without the first one, closing the tab leaves a browser
      // session billing by the minute.
      const signal = AbortSignal.any([req.signal, AbortSignal.timeout(RUN_TIMEOUT_MS)])

      try {
        const { agent } = await getAgent()
        const events = await agent.stream(
          { messages: [...history, { role: 'user', content: message }] },
          {
            configurable: { thread_id: threadId },
            streamMode: ['messages', 'tools', 'custom'],
            // The budget that matters is MAX_STEPS; this only has to stay out
            // of its way. See the note in lib/config.ts.
            recursionLimit: RECURSION_LIMIT,
            signal,
          },
        )

        for await (const [mode, chunk] of events) {
          if (mode === 'messages') {
            const [msg] = chunk as [
              { getType?: () => string; text?: string; usage_metadata?: { input_tokens?: number; output_tokens?: number } },
              unknown,
            ]
            // Tool results travel this channel too. Only the model's own words
            // belong in the answer.
            if (msg.getType?.() !== 'ai') continue
            if (msg.text) {
              answer += msg.text
              send({ type: 'token', text: msg.text })
            }
            if (msg.usage_metadata) {
              ledger.steps += 1
              ledger.inputTokens += msg.usage_metadata.input_tokens ?? 0
              ledger.outputTokens += msg.usage_metadata.output_tokens ?? 0
              price()
            }
            continue
          }

          if (mode === 'tools') {
            // toolCallId is optional on the stream; the tool name is a good
            // enough fallback key for a run that is not calling one tool twice
            // at the same instant.
            const id = chunk.toolCallId ?? chunk.name
            if (chunk.event === 'on_tool_start') {
              const args = argsOf(chunk.input)
              started.set(id, { at: Date.now(), args })
              ledger.toolCalls += 1
              send({ type: 'tool_start', id, name: chunk.name, args })
            } else if (chunk.event === 'on_tool_end' || chunk.event === 'on_tool_error') {
              const call = started.get(id)
              const ms = Date.now() - (call?.at ?? Date.now())
              const preview = previewOf(chunk.event === 'on_tool_end' ? chunk.output : chunk.error)
              // A gate that rejects a call returns normally, so it would
              // otherwise render as a success. Showing it as a failure is the
              // point: the harness refusing bad evidence is worth watching.
              const ok = chunk.event === 'on_tool_end' && !preview.startsWith('REJECTED')
              tools.push({ name: chunk.name, args: call?.args ?? {}, preview, ms, ok })
              send({ type: 'tool_end', id, name: chunk.name, ok, preview, ms })
              price()
            }
            continue
          }

          if (mode === 'custom') {
            const e = chunk as ToolEvent
            if (e.type === 'spend') {
              if (e.searches) ledger.searches += e.searches
              // Browser seconds are reported as elapsed-since-open, so the
              // largest reading is the bill — adding them would count the same
              // minute once per tool call.
              if (e.browserSeconds) ledger.browserSeconds = Math.max(ledger.browserSeconds, e.browserSeconds)
              price()
            } else {
              if (e.type === 'shot') shots.push(e.shot)
              if (e.type === 'teardown') teardowns.push(e.teardown)
              send(e)
            }
          }
        }
      } catch (err) {
        const text = signal.aborted ? 'Run stopped.' : `Run failed: ${(err as Error).message}`
        send({ type: 'error', text })
      } finally {
        // Save whatever the turn produced, including a partial answer — a run
        // the user stopped is still worth keeping.
        await saveMessage(threadId, 'assistant', answer, { tools, shots, teardowns, ledger }).catch(() => {})
        send({ type: 'done' })
        open = false
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Proxies that buffer would hold the whole run and deliver it at once.
      'X-Accel-Buffering': 'no',
    },
  })
}
