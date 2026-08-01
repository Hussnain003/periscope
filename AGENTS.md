<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Periscope — project notes

A competitor teardown agent. Name a rival; it opens their live marketing site, quotes the
positioning, pricing and proof **verbatim**, names the gaps, and writes headlines you could run
against them — citing only pages it actually opened.

Stack: Next.js 16 (App Router) · React 19 · Tailwind v4 · LangChain 1 / LangGraph ·
`@langchain/openrouter` · `playwright-core` (CDP client only) · Supabase · Zod 4.

## The shape

```
lib/agent.ts        createAgent — model, tools, step cap, per-thread checkpointer
lib/config.ts       every knob; the model id is one env var
lib/events.ts       the client/server contract. The ONLY file both sides import
lib/tools/          web_search · read_page · browse · save_teardown (+ visited.ts)
lib/browser/        the leased CDP session and page reading
lib/db.ts           Supabase: threads, messages, screenshot storage
app/api/chat        one turn, streamed as SSE
components/         one column of chat; every card lives in the transcript
```

## Rules that are load-bearing

**Four tools, and one of them is the product.** `save_teardown` is not a formatter — it is the
gate. It rejects any source URL this thread did not fetch (`lib/tools/visited.ts`), and a
`positioning` longer than a headline, because that means the model summarised instead of quoting.
A prompt asking for real citations is a request; this is a gate. Do not move these checks into the
prompt.

**The read ladder.** `read_page` tries plain HTTP first (free) and escalates to the browser
($0.10/hr) only on a block or a page with almost no text. `browse` is for pages that need driving —
pricing toggles, cookie walls. Never make the browser the default rung.

**The browser is leased.** It bills wall-clock from the moment it opens, so it is one session per
thread and it is closed three ways: when the run's response ends (`after()` in `app/api/chat`),
after 90s idle, and by the provider's own `timeoutMinutes` if this process dies holding one. The
first is the one that matters — the other two are process-local, and an idle timer only fires while
something is still running to fire it, which no serverless host promises once a response is done.
The id of an open session is written to `periscope_browser_sessions`, so the instance handling a
delete can stop a session it never opened. A session left open is money. `browse` with an action but
no url on a fresh session refuses rather than scrolling `about:blank` — reading a page over HTTP
does not put it in the browser, and the model forgets that.

**Everything renders in the conversation.** No side panels: tool calls, the live browser view and
the running dollar ledger are all cards in the transcript. If a card needs a fact, it comes over
the SSE stream as a `StreamEvent` — the union in `lib/events.ts` is the whole contract, and the
client switches on exactly one thing.

**Cost is real, and stated.** Tokens are priced at the model's published OpenRouter rate
(`lib/pricing.ts` fetches it once), plus $0.001/search, plus browser seconds. Never show a token
count without the dollars; the point of the ledger is that it is not an abstraction.

**Persistence is best-effort.** Supabase holds threads, messages and screenshots. Every db call
warns and returns empty on failure — a research run that already spent money must not die on a
bookkeeping write. The app is fully usable with no Supabase at all.

**Nothing that matters lives in a module-scope Map.** One long-lived process makes a `Map` look
like state; more than one instance makes it a bug that only shows up under load. `DATABASE_URL`
moves the graph checkpointer into Postgres (`lib/agent.ts`), so a follow-up question keeps its tool
results wherever it lands; without it the checkpointer falls back to memory and `isColdThread`
replays the transcript instead, which costs a re-read of every page. Screenshots have the same
shape: `lib/shots.ts` keeps a bounded in-process copy, but `/api/shot/:id` can only serve it from
the instance that took it — configure Supabase Storage in production or saved cards come back with
broken images.

## Design

One theme, defined entirely in `app/globals.css`: warm paper, ink, a single burnt orange. Rules that
keep it coherent —

- Orange is used for exactly three things: a quote mark, a live state, and the button that starts
  something. Never for a surface.
- Hairlines, not shadows. Depth is paper (`--background`) against white (`--card`).
- Fraunces for anything quoted or headline-sized, Geist for prose, mono only for URLs and numbers.
- `.label` is the one micro-label style; `.paper` is the one card style.
- **Motion has to mean something.** There is exactly one animation in the app: the rotating ring on
  the live-browser card, while the browser is genuinely working. Nothing in the chrome moves.

## Commands

- `pnpm dev` · `pnpm build` · `pnpm typecheck`
- `pnpm smoke "tear down linear.app"` — one real run from the CLI, no UI, no database
- `pnpm db:new <name>` · `pnpm db:push` · `pnpm db:status` · `pnpm db:diff` — the migration history
  in `supabase/migrations/` is the only description of this database. There is no `schema.sql`
  beside it and there should not be: two files describing one database is how they drift. Adding a
  column means a new migration, never an edit to an old one — a migration that has been pushed is
  history, and rewriting it makes every other machine's history a lie.

  One-time setup, and the login is interactive so run it yourself:
  `npx supabase login` then `npx supabase link --project-ref <ref>`.

  LangGraph's four checkpoint tables are deliberately NOT in here. The checkpointer creates them at
  runtime in the `periscope` schema, so `db diff` — which looks at `public` — stays quiet about
  tables no migration will ever own. The migration creates that schema and stops there.

⚠️ Node scripts that import from `lib/` need `tsx --conditions=react-server`, or `server-only`
throws on import. `pnpm smoke` already sets it.
