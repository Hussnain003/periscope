'use client'

import { useEffect, useRef } from 'react'
import type { Turn } from '@/lib/use-chat'
import { Markdown } from './Markdown'
import { ToolCard } from './ToolCard'
import { TeardownCard } from './TeardownCard'
import { CompareStrip } from './CompareStrip'
import { LiveCard } from './LiveCard'

/** Turns, oldest first, pinned to the bottom while a run streams. */
export function Transcript({
  turns,
  running,
  liveUrl,
  pageUrl,
  maxSteps,
}: {
  turns: Turn[]
  running: boolean
  liveUrl: string | null
  pageUrl: string | null
  maxSteps: number
}) {
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, running])

  const teardowns = turns.flatMap((t) => t.teardowns)
  const lastId = turns.at(-1)?.id

  return (
    <div className="mx-auto w-full max-w-[46rem] px-5 pb-10 pt-8 sm:px-8">
      <CompareStrip teardowns={teardowns} />

      <div className="flex flex-col gap-12">
        {turns.map((turn) =>
          turn.role === 'user' ? (
            <p
              key={turn.id}
              className="font-display text-[1.4rem] leading-snug tracking-[-0.01em] first:mt-0"
            >
              {turn.text}
            </p>
          ) : (
            <div key={turn.id} className="flex flex-col gap-6">
              {turn.tools.length > 0 && (
                <div className="border-t border-border">
                  {turn.tools.map((tool) => (
                    <ToolCard key={tool.id} tool={tool} />
                  ))}
                </div>
              )}

              {turn.notices.map((notice, i) => (
                <p key={i} className="text-xs leading-relaxed text-muted-foreground">
                  {notice}
                </p>
              ))}

              {/* The browser lives in the transcript, on the turn that opened it. */}
              {running && turn.id === lastId && (liveUrl || turn.tools.length > 0) && (
                <LiveCard liveUrl={liveUrl} pageUrl={pageUrl} ledger={turn.ledger} maxSteps={maxSteps} />
              )}

              {turn.teardowns.map((teardown, i) => (
                <TeardownCard
                  key={teardown.company + i}
                  teardown={teardown}
                  // Their own site or no image at all. A screenshot of whatever
                  // happened to be open last is worse than none: it reads as
                  // evidence for a page it has nothing to do with.
                  shot={turn.shots.find((s) => sameHost(s.pageUrl, teardown.url))}
                />
              ))}

              {turn.text && <Markdown text={turn.text} />}

              {turn.error && <p className="text-sm text-destructive">{turn.error}</p>}

              {turn.ledger && !running && (
                <p className="font-mono text-[0.7rem] text-muted-foreground">
                  {turn.ledger.steps} steps · {turn.ledger.toolCalls} tools ·{' '}
                  {(turn.ledger.inputTokens + turn.ledger.outputTokens).toLocaleString()} tokens · $
                  {turn.ledger.usd.toFixed(4)}
                </p>
              )}
            </div>
          ),
        )}
      </div>
      <div ref={end} />
    </div>
  )
}

function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).hostname.replace(/^www\./, '') === new URL(b).hostname.replace(/^www\./, '')
  } catch {
    return false
  }
}
