import 'server-only'
import { chromium, type Browser, type Page } from 'playwright-core'
import {
  BROWSER_IDLE_MS,
  BROWSER_MAX_MINUTES,
  HYPERBROWSER_API_KEY,
  browserConfigured,
} from '../config'
import { browserSessionFor, forgetBrowserSession, rememberBrowserSession } from '../db'

/**
 * One cloud browser session per conversation.
 *
 * `playwright-core` is a CDP CLIENT — no Chromium is downloaded, nothing is
 * bundled, the actual browser runs at Hyperbrowser. That is what keeps this a
 * plain Node app you can deploy anywhere.
 *
 * Two things here are load-bearing and both were learned the expensive way:
 *
 *   1. The session bills WALL-CLOCK from the moment it opens, so it is closed
 *      the moment a run ends, reaped after `BROWSER_IDLE_MS` of no tool calls,
 *      and killed by the provider's own `timeoutMinutes` if this process dies
 *      holding one. Three layers because the first two are both process-local:
 *      an idle timer only fires while something is still running to fire it,
 *      which on a serverless host is not a safe assumption.
 *   2. A residential proxy is on by default — a datacenter IP is what most
 *      Cloudflare walls actually flag. Free plans reject proxies with a 402, so
 *      that specific failure degrades to a proxyless stealth session instead of
 *      taking the run down.
 *
 * The id of an open session is also written to the database, because the process
 * that must close a session is not always the one that opened it.
 */

export type BrowserSession = {
  browser: Browser
  page: Page
  /** Watch-the-agent-work URL, embedded in the UI while the session is open. */
  liveUrl: string | null
  openedAt: number
  /** Seconds of billed wall-clock so far. */
  elapsed: () => number
}

type Entry = BrowserSession & { id: string; timer: NodeJS.Timeout; closing?: boolean }

const sessions = new Map<string, Entry>()

/** Set once the provider answers 402 to a proxy session — an account fact, not run state. */
let proxyUnsupported = false

type CreateResponse = { id: string; wsEndpoint?: string; liveUrl?: string }

async function createRemote(useProxy: boolean): Promise<CreateResponse> {
  const res = await fetch('https://api.hyperbrowser.ai/api/session', {
    method: 'POST',
    headers: { 'x-api-key': HYPERBROWSER_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      useProxy,
      // Fingerprint masking. Free-tier allowed and worth more than it looks
      // when the proxy is not available.
      useStealth: true,
      adblock: true,
      trackers: true,
      annoyances: true,
      timeoutMinutes: BROWSER_MAX_MINUTES,
    }),
    signal: AbortSignal.timeout(30_000),
  })

  if (res.status === 402 && useProxy) {
    // "Upgrade your plan" — the proxy is not available on this account at all.
    // Remember it process-wide; retrying per session would cost a round trip
    // every single time.
    proxyUnsupported = true
    return createRemote(false)
  }
  if (!res.ok) {
    throw new Error(`hyperbrowser session ${res.status}: ${await res.text().catch(() => '')}`)
  }
  return (await res.json()) as CreateResponse
}

/**
 * The session for a conversation, opened on first use. Every call refreshes the
 * idle timer, so a session stays alive exactly as long as the agent keeps using it.
 */
export async function getSession(threadId: string): Promise<BrowserSession> {
  if (!browserConfigured()) {
    throw new Error('No browser is configured — set HYPERBROWSER_API_KEY to enable browser tools.')
  }

  const existing = sessions.get(threadId)
  if (existing && !existing.closing && existing.browser.isConnected()) {
    touch(threadId)
    return existing
  }

  const remote = await createRemote(!proxyUnsupported)
  if (!remote.wsEndpoint) throw new Error('hyperbrowser returned no wsEndpoint')

  const browser = await chromium.connectOverCDP(remote.wsEndpoint, { timeout: 45_000 })
  const context = browser.contexts()[0] ?? (await browser.newContext())
  const page = context.pages()[0] ?? (await context.newPage())
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {})

  const openedAt = Date.now()
  const entry: Entry = {
    id: remote.id,
    browser,
    page,
    liveUrl: remote.liveUrl ?? null,
    openedAt,
    elapsed: () => Math.round((Date.now() - openedAt) / 1000),
    timer: setTimeout(() => void closeSession(threadId), BROWSER_IDLE_MS),
  }
  sessions.set(threadId, entry)
  // Written before the first navigation, so a process that dies mid-run still
  // leaves behind enough for the next one to stop the meter.
  await rememberBrowserSession(threadId, remote.id)
  return entry
}

function touch(threadId: string) {
  const entry = sessions.get(threadId)
  if (!entry) return
  clearTimeout(entry.timer)
  entry.timer = setTimeout(() => void closeSession(threadId), BROWSER_IDLE_MS)
}

/**
 * Stop the meter. This is the only call that actually ends the bill — closing
 * the CDP connection just hangs up on a session that keeps running.
 */
async function stopRemote(sessionId: string): Promise<void> {
  // body: '' forces Content-Length: 0 — a bodyless PUT is rejected with 411 and
  // the session would quietly live on holding the plan's one session slot.
  await fetch(`https://api.hyperbrowser.ai/api/session/${sessionId}/stop`, {
    method: 'PUT',
    headers: { 'x-api-key': HYPERBROWSER_API_KEY },
    body: '',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {})
}

/**
 * End a thread's browser session, whether or not this process is the one that
 * opened it. A miss in the local Map is the normal case behind more than one
 * instance, and it is exactly the case where a session would otherwise bill
 * unattended until the provider's own timeout — so it falls through to the id
 * on record rather than returning.
 */
export async function closeSession(threadId: string): Promise<void> {
  const entry = sessions.get(threadId)

  if (!entry) {
    const known = await browserSessionFor(threadId)
    if (known) await stopRemote(known)
    await forgetBrowserSession(threadId)
    return
  }

  if (entry.closing) return
  entry.closing = true
  clearTimeout(entry.timer)
  sessions.delete(threadId)

  await entry.browser.close().catch(() => {})
  await stopRemote(entry.id)
  await forgetBrowserSession(threadId)
}

/** Whether a conversation currently holds an open session (the UI shows the live view). */
export function peekSession(threadId: string): BrowserSession | null {
  const entry = sessions.get(threadId)
  return entry && !entry.closing ? entry : null
}
