'use client'

import type { Teardown } from '@/lib/events'

/**
 * Two teardowns in one thread is a market map.
 *
 * Nobody tears down a single competitor — you do three, and the useful thing is
 * what is true of ALL of them, because that is the sentence none of them are
 * saying and you can. So the moment a second card lands, they line up: what each
 * leads with, what they charge, where each is soft.
 */
export function CompareStrip({ teardowns }: { teardowns: Teardown[] }) {
  if (teardowns.length < 2) return null

  return (
    <section className="mb-12 border-y border-border py-6">
      <p className="label">the field · {teardowns.length} torn down</p>
      <div className="mt-5 grid gap-x-8 gap-y-7 sm:grid-cols-2">
        {teardowns.map((t) => (
          <div key={t.company + t.url} className="min-w-0">
            <div className="flex items-baseline gap-2">
              <p className="font-display text-lg leading-none">{t.company}</p>
              <p className="font-mono text-[0.7rem] text-primary">{t.pricing[0]?.price ?? 'hidden'}</p>
            </div>
            <p className="mt-2 line-clamp-2 text-sm leading-[1.6] text-muted-foreground">{t.positioning}</p>
            {t.gaps[0] && <p className="mt-2 line-clamp-2 text-sm leading-[1.6]">{t.gaps[0]}</p>}
          </div>
        ))}
      </div>
    </section>
  )
}
