import 'server-only'
import { tool } from 'langchain'
import * as z from 'zod'
import type { LangGraphRunnableConfig } from '@langchain/langgraph'
import { SERPER_API_KEY } from '../config'
import { emit } from './ctx'

/**
 * Google, as JSON, through Serper (~$0.001/query).
 *
 * An empty 200 is AUTHORITATIVE — it means the query is genuinely dry, and the
 * tool says so rather than returning nothing and letting the model read that as
 * a transport failure worth retrying.
 */

type SerperResult = { title?: string; link?: string; snippet?: string; date?: string }

export const webSearch = tool(
  async ({ query, count }, config: LangGraphRunnableConfig) => {
    if (!SERPER_API_KEY) return 'web_search is unavailable: SERPER_API_KEY is not set.'

    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': SERPER_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, num: count ?? 8 }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!res.ok) return `Search failed with ${res.status}. Try a different query or read a page directly.`

    emit(config, { type: 'spend', searches: 1 })

    const data = (await res.json()) as {
      organic?: SerperResult[]
      answerBox?: { answer?: string; snippet?: string }
      knowledgeGraph?: { title?: string; description?: string }
    }

    const lines: string[] = []
    const direct = data.answerBox?.answer ?? data.answerBox?.snippet
    if (direct) lines.push(`ANSWER BOX: ${direct}`)
    if (data.knowledgeGraph?.description) {
      lines.push(`KNOWLEDGE PANEL: ${data.knowledgeGraph.title ?? ''} — ${data.knowledgeGraph.description}`)
    }

    const organic = data.organic ?? []
    if (!organic.length && !lines.length) {
      return `No results for "${query}". That is a real answer, not an error — try different wording.`
    }

    for (const [i, r] of organic.entries()) {
      lines.push(
        `${i + 1}. ${r.title ?? 'untitled'}${r.date ? ` (${r.date})` : ''}\n   ${r.link ?? ''}\n   ${r.snippet ?? ''}`,
      )
    }
    return lines.join('\n')
  },
  {
    name: 'web_search',
    description:
      'Search the web and get titles, URLs and snippets. Use this to FIND pages. ' +
      'Snippets are not evidence — open the page before you rely on what it says.',
    schema: z.object({
      query: z.string().describe('The search query. Phrase it the way a person would.'),
      count: z.number().int().min(1).max(15).optional().describe('How many results (default 8).'),
    }),
  },
)
