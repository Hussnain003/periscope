/**
 * One real agent run from the CLI — no Next, no database, no browser needed
 * unless the agent decides it wants one.
 *
 *   pnpm smoke "how much did OpenAI raise in its last round?"
 *
 * This is the fastest way to tell whether a problem is in the harness or in the
 * screen, and it prints every stream mode the UI consumes.
 */
import { getAgent } from '../lib/agent'
import { MODEL, RECURSION_LIMIT } from '../lib/config'
import { closeSession } from '../lib/browser/session'

async function main() {
  const question = process.argv.slice(2).join(' ') || 'Tear down linear.app.'
  console.log(`model: ${MODEL}\nq: ${question}\n${'-'.repeat(60)}`)

  const { agent } = await getAgent()
  const stream = await agent.stream(
    { messages: [{ role: 'user', content: question }] },
    {
      configurable: { thread_id: 'smoke' },
      streamMode: ['updates', 'messages', 'custom'],
      recursionLimit: RECURSION_LIMIT,
    },
  )

  for await (const [mode, chunk] of stream) {
    if (mode === 'messages') {
      const [message] = chunk as [{ text?: string }, unknown]
      if (message.text) process.stdout.write(message.text)
    } else if (mode === 'custom') {
      console.log(`\n  · ${JSON.stringify(chunk)}`)
    } else if (mode === 'updates') {
      for (const value of Object.values(chunk as Record<string, { messages?: unknown[] }>)) {
        const messages = (value?.messages ?? []) as {
          getType?: () => string
          name?: string
          tool_calls?: { name: string; args: unknown }[]
        }[]
        for (const m of messages) {
          for (const call of m.tool_calls ?? []) console.log(`\n  → ${call.name} ${JSON.stringify(call.args)}`)
          if (m.getType?.() === 'tool') console.log(`  ← ${m.name} returned`)
        }
      }
    }
  }

  console.log('\n' + '-'.repeat(60))
  await closeSession('smoke')
  process.exit(0)
}

void main()
