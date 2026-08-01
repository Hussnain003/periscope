/**
 * Every knob the harness has, in one place.
 *
 * The defaults are deliberately conservative: this thing drives a real browser
 * and spends real money, so a runaway loop must hit a wall long before a wallet
 * does. All of them are env-overridable — the model id especially, which is the
 * escalation dial (swap in a bigger model without a code change).
 */

/** Any OpenRouter model id. Needs tool-calling support. */
export const MODEL = process.env.PERISCOPE_MODEL ?? 'minimax/minimax-m3'

/** Hard cap on model calls per run. The agent stops and answers with what it has. */
export const MAX_STEPS = Number(process.env.PERISCOPE_MAX_STEPS ?? 20)

/**
 * LangGraph counts GRAPH steps, not model calls, and one turn of the agent loop
 * is several of them (before-model → model → after-model → tools). Its default
 * of 25 therefore killed runs at the sixth model call — mid-teardown, with the
 * money already spent, and the failure blamed on "recursion" rather than on a
 * budget anyone set.
 *
 * `MAX_STEPS` is the real limit and it is enforced by middleware. This is only
 * the backstop that must sit above it, so leave the headroom generous.
 */
export const RECURSION_LIMIT = Number(process.env.PERISCOPE_RECURSION_LIMIT ?? MAX_STEPS * 8)

/** Wall-clock ceiling for one run, in ms. Aborts the graph mid-flight. */
export const RUN_TIMEOUT_MS = Number(process.env.PERISCOPE_RUN_TIMEOUT_MS ?? 240_000)

/** A cloud browser session is closed after this long with no tool call. It bills wall-clock. */
export const BROWSER_IDLE_MS = Number(process.env.PERISCOPE_BROWSER_IDLE_MS ?? 90_000)

/** Provider-side auto-kill, so a session this process leaks cannot bill forever. */
export const BROWSER_MAX_MINUTES = Number(process.env.PERISCOPE_BROWSER_MAX_MINUTES ?? 15)

/** Serper's flat rate. Cheap, but a hundred queries is still a dollar. */
export const SERPER_USD_PER_QUERY = 0.001

/** Hyperbrowser bills ~$0.10/hr of session wall-clock. */
export const BROWSER_USD_PER_SECOND = 0.1 / 3600

/** Page text handed to the model is truncated here — a long page must not eat the window. */
export const PAGE_TEXT_LIMIT = 12_000

/**
 * Direct Postgres, for the graph checkpointer and nothing else — the rest of the
 * app reaches Supabase over PostgREST, which cannot store a checkpoint.
 *
 * Leave it unset and the checkpointer stays in this process's memory: right for
 * `pnpm dev` and for the smoke script, wrong the moment more than one instance
 * serves the app, because the second turn of a conversation lands on an instance
 * that never saw the first. Use the POOLED connection string; a serverless host
 * opens far more connections than a direct one will accept.
 */
export const DATABASE_URL = process.env.DATABASE_URL ?? ''

/**
 * LangGraph names its four checkpoint tables `checkpoints`, `checkpoint_blobs`,
 * `checkpoint_writes` and `checkpoint_migrations` — no prefix, and this database
 * is shared with another app. They get their own schema so nothing collides.
 */
export const CHECKPOINT_SCHEMA = process.env.PERISCOPE_CHECKPOINT_SCHEMA ?? 'periscope'

export const OPENROUTER_KEY = process.env.OPENROUTER_KEY ?? process.env.OPENROUTER_API_KEY ?? ''
export const SERPER_API_KEY = process.env.SERPER_API_KEY ?? ''
export const HYPERBROWSER_API_KEY = process.env.HYPERBROWSER_API_KEY ?? ''

export function browserConfigured(): boolean {
  return Boolean(HYPERBROWSER_API_KEY)
}
