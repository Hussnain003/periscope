import 'server-only'
import type { Page } from 'playwright-core'
import { PAGE_TEXT_LIMIT } from '../config'
import { putShot } from '../shots'
import type { Shot } from '../events'

/**
 * Turning a live page into something a model can act on.
 *
 * The model gets three things and no markup: the visible text, the links it
 * could follow next, and a screenshot the human can see. Handing over raw HTML
 * would spend most of the context window on class names.
 */

export type PageRead = {
  url: string
  title: string
  text: string
  links: { text: string; href: string }[]
  truncated: boolean
}

export async function readPage(page: Page): Promise<PageRead> {
  const raw = await page.evaluate(() => {
    // innerText, not textContent: it respects display:none and line breaks, so
    // what comes back is roughly what a person sees.
    const text = document.body?.innerText ?? ''
    const links = Array.from(document.querySelectorAll('a[href]'))
      .map((a) => ({
        text: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
        href: (a as HTMLAnchorElement).href,
      }))
      .filter((l) => l.text.length > 1 && /^https?:/.test(l.href))
    return { title: document.title, text, links }
  })

  const text = raw.text.replace(/\n{3,}/g, '\n\n').trim()
  const seen = new Set<string>()
  const links = raw.links
    .filter((l) => (seen.has(l.href) ? false : (seen.add(l.href), true)))
    .slice(0, 30)

  return {
    url: page.url(),
    title: raw.title,
    text: text.slice(0, PAGE_TEXT_LIMIT),
    links,
    truncated: text.length > PAGE_TEXT_LIMIT,
  }
}

/** A JPEG of the viewport, stashed for the UI to fetch by id. */
export async function capture(page: Page): Promise<Shot | null> {
  try {
    const bytes = await page.screenshot({ type: 'jpeg', quality: 55, timeout: 15_000 })
    const stored = await putShot(Buffer.from(bytes))
    return { ...stored, pageUrl: page.url(), title: await page.title().catch(() => '') }
  } catch {
    // A screenshot is a nicety. A page that will not render one still has text.
    return null
  }
}

/** What the model sees as the tool result. */
export function renderRead(read: PageRead): string {
  const links = read.links.length
    ? `\n\nLINKS ON PAGE:\n${read.links.map((l) => `- ${l.text} → ${l.href}`).join('\n')}`
    : ''
  const cut = read.truncated ? '\n\n[text truncated]' : ''
  return `URL: ${read.url}\nTITLE: ${read.title}\n\n${read.text}${cut}${links}`
}
