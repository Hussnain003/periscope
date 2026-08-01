# Periscope

**Know exactly what your competitors are saying.**

Name a competitor. Periscope opens their live marketing site, quotes the positioning, the pricing
and the proof *word for word*, finds the gaps in what they claim, and hands you headlines you can
run against them — with a screenshot and the list of pages it actually read.

It is a small, readable example of an **agent harness**: LangChain / LangGraph driving a model over
OpenRouter, four tools, a real cloud browser, a live token-and-dollar ledger, and gates that stop
the model inventing its evidence.

---

## The problem it solves

Competitive positioning work is done by hand, badly. A marketer opens eight tabs, copies headlines
into a doc, guesses at the pricing behind the "Contact sales" button, and the doc is stale in a
month. The expensive part is not the analysis, it is **collecting the exact words** — because
"they emphasise collaboration" is useless and *"The product development system for teams and
agents"* is something you can write against.

So Periscope does the collecting, from the live page, verbatim, and produces one artifact:

| | |
|---|---|
| **positioning** | their hero line, exactly as written |
| **audience / offer** | who they say it is for, and what they ask you to do |
| **pricing** | published tiers, or the finding that there aren't any |
| **proof** | the numbers, logos and quotes they lead with |
| **angles / gaps** | the themes they repeat, and where they are silent |
| **counter-headlines** | copy you could run at each gap, one click to the clipboard |
| **sources** | every page it opened — and it opened all of them |

Tear down a second competitor in the same thread and the cards line up into a field view, because
the valuable sentence is usually the one **none** of them are saying.

---

## Running it

```bash
pnpm install
cp .env.example .env.local     # fill in the keys below
pnpm dev                       # http://localhost:3000
```

The database lives in [`supabase/migrations/`](supabase/migrations). Point the CLI at your project
once, then push:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
pnpm db:push
```

Without any of it the app still runs — you just lose thread history.

| Command | What it does |
|---|---|
| `pnpm db:new <name>` | start a new migration; edit the file it prints |
| `pnpm db:push` | apply everything the project has not seen yet |
| `pnpm db:status` | which migrations are applied locally vs remotely |
| `pnpm db:diff` | SQL for changes made in the dashboard but not written down |

| Variable | Why |
|---|---|
| `OPENROUTER_KEY` | **required** — every model call, any model on OpenRouter |
| `SERPER_API_KEY` | **required** — Google results as JSON, ~$0.001/query |
| `HYPERBROWSER_API_KEY` | **required** — the cloud browser, connected over CDP |
| `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_ROLE_KEY` | optional locally, **required in production** — thread history, and screenshots that survive the instance that took them |
| `DATABASE_URL` | optional locally, **required in production** — pooled Postgres for the graph checkpointer, so a follow-up question keeps its tool results on whichever instance answers it |
| `PERISCOPE_MODEL` | defaults to `minimax/minimax-m3`; any tool-calling model id works |
| `PERISCOPE_MAX_STEPS` | model calls per run before it must answer (20) |

One run from the CLI — no UI, no database:

```bash
pnpm smoke "tear down linear.app"
```

---

## How it is built

```
lib/
  agent.ts          createAgent — model + tools + step cap + per-thread memory
  config.ts         every knob, one file
  events.ts         the client/server contract (the only file both sides import)
  tools/
    search.ts       web_search      — Serper
    read.ts         read_page       — HTTP first, escalates to the browser
    browse.ts       browse          — the live browser: navigate and interact
    teardown.ts     save_teardown   — the deliverable, behind an evidence gate
    visited.ts      what this thread actually opened
  browser/          the CDP session (playwright-core, no bundled Chromium)
  db.ts             Supabase: threads, messages, screenshot storage
app/api/chat        one turn, streamed as SSE
components/         one column of chat — every card lives in the transcript
```

**The model is one env var.** `@langchain/openrouter` means `PERISCOPE_MODEL=anthropic/claude-sonnet-5`
is the entire diff to escalate.

**The harness is where quality comes from, not the prompt.** Four things are enforced in code:

- **Evidence gate.** `save_teardown` checks every cited URL against the set of pages this thread
  actually fetched. Invented citations are dropped; a card with none left is rejected and the model
  is told to go and read the page. A prompt asking for real sources is a request — this is a gate.
- **Verbatim check.** A "positioning" longer than a headline is the model summarising, so it bounces.
- **Step cap.** `modelCallLimitMiddleware` with `exitBehavior: 'end'` — at the limit the agent writes
  its answer from what it has instead of dying at the wall.
- **A read ladder.** `read_page` tries plain HTTP (free) and escalates to the browser ($0.10/hr) only
  when the page comes back blocked or thin. Most pages never reach the expensive rung.

**Everything is on screen.** Tool calls, the live browser view, tokens, searches, browser seconds and
the running dollar total all render inside the conversation as it happens — no side panel, nothing
hidden. The cost is real: tokens at the model's published OpenRouter rate, plus $0.001 per search,
plus the browser session's wall-clock.

**The browser is leased, not left open.** It bills by wall-clock, so the session is per thread,
reaped after 90s idle, and closed immediately when a run is stopped or a thread deleted.

## Known limits

- One process, in-memory conversation state. Thread transcripts survive a restart (Postgres) and are
  replayed to the model; the tool results behind them do not.
- Screenshots go to Supabase Storage when it is configured, and to a bounded in-memory map when it
  is not — where they die with the process.
- Sites that hard-block datacenter IPs can still wall the browser. The run says so rather than
  inventing the page.
