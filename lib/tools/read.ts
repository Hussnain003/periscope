import 'server-only'
import { tool } from 'langchain'
import * as z from 'zod'
import type { LangGraphRunnableConfig } from '@langchain/langgraph'
import { PAGE_TEXT_LIMIT, browserConfigured } from '../config'
import { getSession } from '../browser/session'
import { capture, readPage, renderRead } from '../browser/page'
import { emit, threadOf } from './ctx'
import { noteVisit } from './visited'

/**
 * Read a page the cheap way first.
 *
 * Plain HTTP costs nothing and answers most of the time. When it doesn't — a
 * bot wall, or a JS shell with no text in the HTML — this escalates to the
 * cloud browser instead of handing the model an empty string. That ladder is
 * the whole trick: the expensive rung only runs when the free one failed.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&(?:quot|#34);/g, '"')
    .replace(/&(?:#39|apos);/g, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export const readPageTool = tool(
  async ({ url }, config: LangGraphRunnableConfig) => {
    let status = 0
    let text = ''

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
        redirect: 'follow',
        signal: AbortSignal.timeout(20_000),
      })
      status = res.status
      if (res.ok) text = htmlToText(await res.text())
    } catch {
      status = 0 // network error, DNS, timeout — treat like a failed fetch
    }

    // A page that answered with real text is done. Under ~400 characters it is
    // almost always a JS shell or an interstitial, not a short article.
    if (status >= 200 && status < 300 && text.length > 400) {
      noteVisit(threadOf(config), url)
      const cut = text.length > PAGE_TEXT_LIMIT
      return `URL: ${url}\nSOURCE: http\n\n${text.slice(0, PAGE_TEXT_LIMIT)}${cut ? '\n\n[text truncated]' : ''}`
    }

    if (!browserConfigured()) {
      return `Could not read ${url} over HTTP (status ${status || 'network error'}) and no browser is configured.`
    }

    emit(config, { type: 'notice', text: `HTTP read of ${new URL(url).hostname} was thin — escalating to the browser.` })

    const session = await getSession(threadOf(config))
    emit(config, { type: 'browser', liveUrl: session.liveUrl, pageUrl: url })

    await session.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
    const read = await readPage(session.page)
    noteVisit(threadOf(config), read.url)
    const shot = await capture(session.page)
    if (shot) emit(config, { type: 'shot', shot })
    emit(config, { type: 'spend', browserSeconds: session.elapsed() })

    return `SOURCE: browser (HTTP returned ${status || 'a network error'})\n${renderRead(read)}`
  },
  {
    name: 'read_page',
    description:
      'Read the text of a page by URL. Tries plain HTTP first and falls back to the browser ' +
      'if the page is blocked or renders client-side. Use this for reading; use browser_open ' +
      'only when you need to interact with the page.',
    schema: z.object({ url: z.string().describe('Absolute URL, including https://') }),
  },
)
