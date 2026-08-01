'use client'

import type { Ledger } from '@/lib/events'
import { LottieMark } from './Lottie'

/**
 * The browser, inside the conversation.
 *
 * The provider streams a live view of the actual tab, so this is not a
 * reconstruction — it is the competitor's site being driven while you read the
 * answer being written from it. It belongs in the transcript rather than in a
 * side panel: there is one column, and everything happens in it.
 */
export function LiveCard({
  liveUrl,
  pageUrl,
  ledger,
  maxSteps,
}: {
  liveUrl: string | null
  pageUrl: string | null
  ledger?: Ledger
  maxSteps: number
}) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-border bg-card">
      <figcaption className="flex items-center gap-2.5 px-4 py-2.5">
        <LottieMark name="sweep" className="size-3.5" />
        <span className="label text-primary">live</span>
        <span className="truncate font-mono text-[0.7rem] text-muted-foreground">
          {pageUrl?.replace(/^https?:\/\/(www\.)?/, '') ?? 'opening…'}
        </span>
      </figcaption>

      {liveUrl && (
        <iframe
          src={liveUrl}
          title="Live browser"
          className="aspect-[16/10] w-full border-y border-border"
          sandbox="allow-same-origin allow-scripts"
        />
      )}

      <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 py-2.5 font-mono text-[0.7rem] text-muted-foreground">
        <span>
          step <span className="text-foreground">{ledger?.steps ?? 0}</span>/{maxSteps}
        </span>
        <span>
          tools <span className="text-foreground">{ledger?.toolCalls ?? 0}</span>
        </span>
        <span>
          tokens{' '}
          <span className="text-foreground">
            {((ledger?.inputTokens ?? 0) + (ledger?.outputTokens ?? 0)).toLocaleString()}
          </span>
        </span>
        <span>
          browser <span className="text-foreground">{ledger?.browserSeconds ?? 0}s</span>
        </span>
        <span className="text-primary">${(ledger?.usd ?? 0).toFixed(4)}</span>
      </div>
    </figure>
  )
}
