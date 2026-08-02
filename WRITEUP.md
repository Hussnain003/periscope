# Periscope — Written Note

## The problem

Competitive positioning is usually done by hand, badly. A marketer opens a dozen tabs, copies
headlines into a doc, guesses at the pricing behind a "Contact Sales" button, and the doc is stale
within a month. The hard part was never the analysis — it's collecting the *exact words* a
competitor uses. "They emphasize collaboration" is useless; their actual homepage headline is
something you can write copy against.

Periscope automates that collection. Give it a competitor's name or URL and it opens their live
marketing site, pulls their positioning, pricing, and proof verbatim, finds the gaps in what they
claim, and generates counter-headlines — with every claim linked back to a page it actually opened.

## How the harness is designed

It's a LangGraph/LangChain agent loop (model → tools → model) wrapped in a harness that does the
actual quality control, not the prompt:

- **Four tools, and one of them is the product.** `web_search`, `read_page`, `browse`, and
  `save_teardown`. The last one is a gate, not a formatter — it rejects any cited source URL the
  thread didn't actually fetch, and rejects "positioning" text longer than a headline, because that
  means the model summarized instead of quoting. Enforcing this in code instead of just asking for
  it in the prompt was the main design decision of the whole project.
- **A cost-aware read ladder.** `read_page` tries a plain HTTP request first, which is free, and
  only escalates to a real browser session when the page comes back blocked or mostly empty. The
  browser bills by the second, so most pages never need it.
- **A step cap with a graceful exit.** The agent stops calling tools after a fixed number of model
  calls and writes its answer from what it already has, instead of erroring out or looping until the
  bill notices.
- **Per-thread persistence.** Supabase stores threads, messages, and screenshots; a
  Postgres-backed LangGraph checkpointer keeps each thread's tool results around so a follow-up
  question doesn't force a re-read of pages already fetched.
- **Cost is shown, not hidden.** A live token-and-dollar ledger renders in the chat as the run
  happens — token cost at the model's real rate, plus search cost, plus browser seconds.

## What it does

Ask it to tear down a competitor. It searches for their site if needed, opens the homepage in a
real browser (so it can screenshot the page as a visitor would see it), reads the pricing and
product pages over plain HTTP, and produces one card per competitor: positioning, audience/offer,
pricing, proof, gaps, counter-headlines, and the full list of sources it opened. Run it again on a
second competitor in the same thread and the cards line up side by side.

## How long it took

About one weekend, worked as a focused, tightly-scoped build rather than a full-week project.

## What I'd build next

- **A compare view.** The most valuable insight is usually the thing *none* of the competitors are
  saying — that's easiest to see when two or three teardowns sit side by side instead of stacked in
  a chat thread.
- **Staleness tracking.** Re-check a competitor's site on a schedule and flag a teardown as
  outdated when the source pages change, instead of relying on someone to remember to re-run it.
- **Multi-page pricing handling.** Pricing pages with toggles, regional variants, or "request a
  quote" flows still need manual judgment calls right now; a more structured pricing extractor would
  help there.
