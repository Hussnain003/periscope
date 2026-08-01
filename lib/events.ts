/**
 * The wire contract between the harness and the screen.
 *
 * Client-safe on purpose: this file must never import anything server-side, so
 * the React components and the route handler can agree on one set of types.
 */

/** A conversation, as the sidebar sees it. Mirrors public.periscope_threads. */
export type ThreadRow = { id: string; title: string; updated_at: string }

export type Shot = {
  id: string
  /** Where to fetch it: a Supabase Storage URL, or /api/shot/<id> in memory. */
  src: string
  /** Page the screenshot was taken of. */
  pageUrl: string
  title: string
}

/**
 * The product. One competitor's marketing site, read and reduced to the things
 * a positioning decision actually needs — in THEIR words, with the pages that
 * were opened to get them.
 */
export type Teardown = {
  company: string
  url: string
  /** The hero line, verbatim. The single most-copied sentence in marketing. */
  positioning: string
  /** Who they say it is for, verbatim where possible. */
  audience: string
  /** The primary call to action, verbatim ("Start free", "Book a demo"). */
  offer: string
  pricing: { tier: string; price: string; note?: string }[]
  /** Proof they lead with: numbers, logos, testimonials. Verbatim. */
  proof: string[]
  /** The recurring messaging themes across their pages. */
  angles: string[]
  /** Where they are vague, silent or weak — the openings to attack. */
  gaps: string[]
  /** Copy you could run against them, each aimed at one of those gaps. */
  counterHeadlines: string[]
  /** Pages actually opened. The harness rejects any URL that was not. */
  sources: string[]
}

/** The running tally the UI shows while a run is in flight. */
export type Ledger = {
  /** Model calls made. Capped — see MAX_STEPS. */
  steps: number
  toolCalls: number
  inputTokens: number
  outputTokens: number
  searches: number
  browserSeconds: number
  /** Tokens + Serper queries + browser wall-clock, in USD. */
  usd: number
}

export const emptyLedger = (): Ledger => ({
  steps: 0,
  toolCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  searches: 0,
  browserSeconds: 0,
  usd: 0,
})

/** What a tool writes back through `config.writer` while it runs. */
export type ToolEvent =
  | { type: 'browser'; liveUrl: string | null; pageUrl?: string }
  | { type: 'shot'; shot: Shot }
  | { type: 'notice'; text: string }
  | { type: 'teardown'; teardown: Teardown }
  /** Money the harness spent outside the model. */
  | { type: 'spend'; searches?: number; browserSeconds?: number }

/** What the browser receives, one per SSE frame. */
export type StreamEvent =
  | { type: 'token'; text: string }
  | { type: 'tool_start'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_end'; id: string; name: string; ok: boolean; preview: string; ms: number }
  | { type: 'browser'; liveUrl: string | null; pageUrl?: string }
  | { type: 'shot'; shot: Shot }
  | { type: 'notice'; text: string }
  | { type: 'teardown'; teardown: Teardown }
  | { type: 'ledger'; ledger: Ledger }
  | { type: 'error'; text: string }
  | { type: 'done' }
