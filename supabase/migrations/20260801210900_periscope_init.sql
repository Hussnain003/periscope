-- Periscope's entire database.
--
-- There is no auth in this app, so there is no browser-side Supabase client
-- either: RLS is ENABLED with zero policies (the anon key can read nothing) and
-- every query goes through a Next route handler using the service-role key.

create table if not exists public.periscope_threads (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default 'New teardown',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.periscope_messages (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.periscope_threads(id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null default '',
  -- The turn's tool calls, screenshots and cost ledger. Kept as jsonb because
  -- it is display data: the UI replays it, nothing queries inside it.
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists periscope_messages_thread_idx
  on public.periscope_messages (thread_id, created_at);

-- A cloud browser session that may still be running, by thread.
--
-- The session handle itself is a live CDP connection held in one process's
-- memory; this is the id needed to stop it over the provider's API from any
-- other one. thread_id is text, not a uuid reference: the smoke script uses
-- 'smoke', and a thread created while Supabase was unreachable has no row to
-- reference. A row here means "this may still be billing".
create table if not exists public.periscope_browser_sessions (
  thread_id  text primary key,
  session_id text not null,
  opened_at  timestamptz not null default now()
);

alter table public.periscope_threads          enable row level security;
alter table public.periscope_messages         enable row level security;
alter table public.periscope_browser_sessions enable row level security;

-- LangGraph's checkpointer creates its own tables — `checkpoints`,
-- `checkpoint_blobs`, `checkpoint_writes`, `checkpoint_migrations` — on first
-- use, at runtime, which puts them outside this migration history entirely.
-- Giving them their own schema is what keeps that from mattering: `db diff`
-- compares `public` and never sees tables no migration here will ever own.
-- Creating the tables is the checkpointer's job. Creating the schema is not.
create schema if not exists periscope;
