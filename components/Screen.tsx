'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, Plus, Square } from 'lucide-react'
import type { ThreadRow } from '@/lib/events'
import { useChat } from '@/lib/use-chat'
import { Mark } from './Mark'
import { Onboarding, useOnboarding } from './Onboarding'
import { Sidebar } from './Sidebar'
import { Transcript } from './Transcript'

const EXAMPLES = [
  'Tear down Linear.',
  'Compare how Notion and Coda position against each other.',
  'Tear down Webflow and Framer, then tell me the sentence neither of them is saying.',
]

/**
 * One content column, one masthead, one composer.
 *
 * The masthead carries the two facts that would otherwise clutter the sidebar —
 * which model is running and what this thread has cost — because they belong to
 * the conversation, not to the navigation.
 */
export function Screen({
  model,
  maxSteps,
  initialThreads,
}: {
  model: string
  maxSteps: number
  initialThreads: ThreadRow[]
}) {
  const [threads, setThreads] = useState(initialThreads)
  const [activeId, setActiveId] = useState<string | null>(initialThreads[0]?.id ?? null)
  const [draft, setDraft] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const onboarding = useOnboarding()

  const { turns, running, liveUrl, pageUrl, send, stop, claim } = useChat(activeId)

  const refresh = useCallback(async () => {
    const body = (await fetch('/api/threads')
      .then((r) => r.json())
      .catch(() => ({ threads: [], persisted: false }))) as { threads: ThreadRow[]; persisted: boolean }
    // Without persistence the server has no list, and overwriting with an empty
    // one would delete the session in front of the user.
    if (body.persisted) setThreads(body.threads)
    return body.persisted ? body.threads : threads
  }, [threads])

  const newThread = useCallback(async () => {
    const body = (await fetch('/api/threads', { method: 'POST', body: '{}' })
      .then((r) => r.json())
      .catch(() => ({}))) as { thread?: ThreadRow }

    // No Supabase (or no tables yet) means no history — but the agent needs
    // nothing except an id, so the app still runs on an ephemeral one.
    const thread = body.thread ?? {
      id: crypto.randomUUID(),
      title: 'New teardown',
      updated_at: new Date().toISOString(),
    }
    // Claim before the id reaches state, or the load-history effect races the
    // first message of the thread and eats it.
    claim(thread.id)
    setThreads((prev) => [thread, ...prev])
    setActiveId(thread.id)
    return thread.id
  }, [claim])

  // A thread always exists before anything is typed, so `send` never has to
  // create one mid-flight — the route names it after the first question.
  useEffect(() => {
    if (!activeId && threads.length === 0) void newThread()
  }, [activeId, threads.length, newThread])

  const submit = async () => {
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    // A thread created right now is passed explicitly: the hook has not
    // re-rendered with it yet, and the turn would otherwise go nowhere.
    const id = activeId ?? (await newThread())
    if (!id) return
    await send(text, id)
    void refresh()
  }

  const remove = async (id: string) => {
    await fetch(`/api/threads/${id}`, { method: 'DELETE' })
    const left = await refresh()
    if (activeId === id) setActiveId(left[0]?.id ?? null)
  }

  const spent = turns.reduce((sum, turn) => sum + (turn.ledger?.usd ?? 0), 0)
  const title = threads.find((t) => t.id === activeId)?.title ?? 'New teardown'

  return (
    <div className="flex h-dvh">
      <Sidebar
        threads={threads}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={() => void newThread()}
        onDelete={(id) => void remove(id)}
        onHelp={onboarding.show}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-5 sm:px-8">
          <Mark className="size-4 text-primary md:hidden" />
          <span className="truncate text-sm text-muted-foreground">{turns.length > 0 ? title : ''}</span>
          <span className="ml-auto flex items-center gap-4 font-mono text-[0.7rem] text-muted-foreground">
            {spent > 0 && <span>${spent.toFixed(4)}</span>}
            <span className="hidden sm:inline">{model}</span>
            <button
              type="button"
              onClick={() => void newThread()}
              className="md:hidden"
              aria-label="New teardown"
            >
              <Plus className="size-4" />
            </button>
          </span>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {turns.length === 0 ? (
            <div className="mx-auto flex h-full w-full max-w-[46rem] flex-col justify-center px-5 pb-8 sm:px-8">
              <p className="label">competitor teardowns, with receipts</p>
              <h1 className="mt-5 max-w-xl font-display text-[2.75rem] leading-[1.06] tracking-[-0.02em] sm:text-[3.5rem]">
                Know exactly what they&apos;re saying.
              </h1>
              <p className="mt-6 max-w-lg text-[0.98rem] leading-[1.7] text-muted-foreground">
                Name a competitor. Periscope opens their live site, quotes the positioning, the price
                and the proof word for word, and hands you the gaps — plus headlines you can run
                against them.
              </p>

              <div className="mt-10 max-w-xl border-t border-border">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => {
                      setDraft(example)
                      box.current?.focus()
                    }}
                    className="group flex w-full items-center justify-between gap-6 border-b border-border py-3.5 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {example}
                    <ArrowUp className="size-3.5 rotate-45 opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Transcript
              turns={turns}
              running={running}
              liveUrl={liveUrl}
              pageUrl={pageUrl}
              maxSteps={maxSteps}
            />
          )}
        </div>

        <div className="mx-auto w-full max-w-[46rem] shrink-0 px-5 pb-7 pt-3 sm:px-8">
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-1.5 transition-colors focus-within:border-foreground/25">
            <textarea
              ref={box}
              rows={1}
              value={draft}
              placeholder="Name a competitor…"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void submit()
                }
              }}
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-3 py-2 text-[0.95rem] outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={running ? stop : () => void submit()}
              disabled={!running && !draft.trim()}
              aria-label={running ? 'Stop' : 'Send'}
              className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:bg-muted disabled:text-muted-foreground"
            >
              {running ? <Square className="size-3 fill-current" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
        </div>
      </main>

      <Onboarding open={onboarding.open} onClose={onboarding.close} />
    </div>
  )
}
