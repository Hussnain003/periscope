import 'server-only'

/**
 * What a conversation has actually done.
 *
 * This exists for one reason: a teardown is worthless if its "sources" are URLs
 * the model remembered rather than read. `save_teardown` checks every claimed
 * source against `visits`, so a citation means a page that was fetched in this
 * session — not a plausible-looking link.
 *
 * `browsedHosts` backs the second rule: the card carries a screenshot of the
 * competitor's own homepage, so the run has to have LOADED it in the browser,
 * not just read its HTML. `browserBroken` is the escape hatch — when the
 * browser itself is unavailable, that rule stops applying rather than making
 * the run impossible.
 *
 * The prompt asks for all of this too, but a prompt is a request and this is a
 * gate. Small models will cite a pricing page they never opened.
 */

const visits = new Map<string, Set<string>>()
const browsedHosts = new Map<string, Set<string>>()
const browserBroken = new Set<string>()

/** Compare on origin + path: query strings and #fragments are not new pages. */
function normalise(url: string): string {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname.replace(/\/$/, '')}`.toLowerCase()
  } catch {
    return url.trim().toLowerCase()
  }
}

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return url.trim().toLowerCase()
  }
}

function add(map: Map<string, Set<string>>, threadId: string, value: string) {
  const set = map.get(threadId) ?? new Set<string>()
  set.add(value)
  map.set(threadId, set)
}

export function noteVisit(threadId: string, url: string): void {
  add(visits, threadId, normalise(url))
}

export function wasVisited(threadId: string, url: string): boolean {
  return visits.get(threadId)?.has(normalise(url)) ?? false
}

/** Called when a page was genuinely loaded in the cloud browser. */
export function noteBrowsed(threadId: string, url: string): void {
  add(browsedHosts, threadId, host(url))
}

export function wasBrowsed(threadId: string, url: string): boolean {
  return browsedHosts.get(threadId)?.has(host(url)) ?? false
}

/** The browser could not be opened at all — stop requiring screenshots. */
export function noteBrowserBroken(threadId: string): void {
  browserBroken.add(threadId)
}

export function isBrowserBroken(threadId: string): boolean {
  return browserBroken.has(threadId)
}
