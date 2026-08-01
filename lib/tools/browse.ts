import 'server-only'
import { tool } from 'langchain'
import * as z from 'zod'
import type { Locator } from 'playwright-core'
import type { LangGraphRunnableConfig } from '@langchain/langgraph'
import { getSession } from '../browser/session'
import { capture, readPage, renderRead } from '../browser/page'
import { emit, threadOf } from './ctx'
import { noteBrowsed, noteBrowserBroken, noteVisit } from './visited'

/**
 * The live browser: one tool that navigates AND interacts.
 *
 * Marketing sites are exactly the pages plain HTTP is worst at — hero copy
 * injected by the framework, pricing behind a monthly/annual toggle, a cookie
 * wall in front of everything. So the agent gets a real tab it can click in,
 * and every call returns the page's text to the model plus a screenshot to the
 * human, which is what makes the teardown checkable.
 */

export const browse = tool(
  async ({ url, action, target, text }, config: LangGraphRunnableConfig) => {
    const threadId = threadOf(config)

    let session
    try {
      session = await getSession(threadId)
    } catch (err) {
      // No browser at all — remember it, so the screenshot rule in
      // save_teardown stops applying instead of blocking the whole run.
      noteBrowserBroken(threadId)
      return `The browser is unavailable: ${(err as Error).message}. Use read_page and say so in the teardown.`
    }
    const page = session.page

    // Acting on a session that has never navigated means acting on about:blank.
    // Reading a page over HTTP does not put it in the browser, and the model
    // reliably forgets that, so say so instead of scrolling an empty tab.
    if (!url && page.url() === 'about:blank') {
      return 'Nothing is open in the browser yet. Call browse with a url first, then act on it.'
    }

    emit(config, { type: 'browser', liveUrl: session.liveUrl, pageUrl: url ?? page.url() })

    let note = ''

    if (url) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
        noteVisit(threadId, url)
        noteBrowsed(threadId, url)
        note = `Opened ${url}.`
      } catch (err) {
        return `Could not open ${url}: ${(err as Error).message}`
      }
    }

    if (action) {
      // A target may be a CSS selector or just the words on the button. Try the
      // selector, then the visible text — models write both, and refusing one
      // of them wastes a turn.
      const locate = (t: string): Locator =>
        /^[.#[]|^[a-z]+[.#[]/i.test(t) ? page.locator(t).first() : page.getByText(t, { exact: false }).first()

      try {
        if (action === 'click') {
          if (!target) return 'click needs a target.'
          await locate(target).click({ timeout: 15_000 })
        } else if (action === 'type') {
          if (!target || text == null) return 'type needs a target and text.'
          await locate(target).fill(text, { timeout: 15_000 })
        } else if (action === 'press') {
          await page.keyboard.press(text || 'Enter')
        } else if (action === 'scroll') {
          await page.mouse.wheel(0, text === 'up' ? -900 : 900)
        }
        note = `${note} Did ${action}${target ? ` on "${target}"` : ''}.`.trim()
      } catch (err) {
        // Failures come back as a tool result, not an exception: the model can
        // look at the screenshot and pick a different target.
        note = `${note} The ${action} failed: ${(err as Error).message}`.trim()
      }
    }

    // Let client-rendered copy paint before reading it.
    await page.waitForTimeout(1200)

    const read = await readPage(page)
    noteVisit(threadId, read.url)
    const shot = await capture(page)
    if (shot) emit(config, { type: 'shot', shot })
    emit(config, { type: 'spend', browserSeconds: session.elapsed() })

    return `${note}\n${renderRead(read)}`
  },
  {
    name: 'browse',
    description:
      'Open a URL in the live browser and/or interact with the page already open, then return its ' +
      'visible text, its links and a screenshot. Required once per competitor, on their homepage, ' +
      'because the teardown needs that screenshot. After that prefer read_page: this is roughly ' +
      'twenty times slower and bills browser time, so use it only when read_page comes back thin, ' +
      'when copy sits behind a toggle or a cookie wall, or when you must click something. ' +
      'Pass url to navigate, action to interact, or both.',
    schema: z.object({
      url: z.string().optional().describe('Absolute URL to open first, including https://'),
      action: z
        .enum(['click', 'type', 'press', 'scroll'])
        .optional()
        .describe('Interaction to perform after navigating (e.g. click an "Annual" pricing toggle).'),
      target: z.string().optional().describe('What to act on — the visible text of the element, or a CSS selector.'),
      text: z
        .string()
        .optional()
        .describe('Text to type, the key to press (default Enter), or "up"/"down" for scroll.'),
    }),
  },
)
