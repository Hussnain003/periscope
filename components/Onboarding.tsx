'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Mark } from './Mark'

const KEY = 'periscope.onboarded'

/**
 * What this thing is, on first open.
 *
 * A blank chat box explains nothing and "AI research assistant" explains less.
 * Three numbered lines: what you type, what it does, what you get — then the one
 * sentence that makes the output trustworthy, which is that it cannot cite a
 * page it did not open.
 *
 * Nothing here moves. A dialog you are reading is the worst possible place for
 * an animation — it competes with the text it is supposed to introduce.
 */
export function Onboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/10 p-4 backdrop-blur-[2px]">
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card px-8 pb-8 pt-9">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>

        <Mark className="size-7 text-primary" />

        <h2 className="mt-6 font-display text-[1.75rem] leading-[1.15] tracking-[-0.02em]">
          Competitor teardowns,
          <br />
          with receipts.
        </h2>
        <p className="mt-3 text-sm leading-[1.65] text-muted-foreground">
          Periscope reads a rival&apos;s live marketing site the way a strategist would — and quotes
          it, rather than summarising it.
        </p>

        <ol className="mt-8 space-y-5 border-t border-border pt-6">
          <Step n="01" title="Name a competitor">
            &ldquo;Tear down Framer.&rdquo; A name or a URL is enough.
          </Step>
          <Step n="02" title="Watch it read their site">
            It searches, opens the homepage, pricing and product pages, and drives a real browser when
            a page needs clicking — visible in the conversation as it happens.
          </Step>
          <Step n="03" title="Take the teardown">
            Positioning, price, proof and gaps, verbatim, plus headlines you can run against them.
            Every source is a page it actually opened; invented citations are rejected.
          </Step>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-8 w-full rounded-xl bg-primary py-2.5 text-sm text-primary-foreground transition-opacity hover:opacity-90"
        >
          Start a teardown
        </button>
      </div>
    </div>
  )
}

function Step({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="label pt-0.5">{n}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm leading-[1.6] text-muted-foreground">{children}</p>
      </div>
    </li>
  )
}

/** Shows once, then never again — unless asked for from the sidebar. */
export function useOnboarding() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem(KEY)) setOpen(true)
  }, [])

  return {
    open,
    show: () => setOpen(true),
    close: () => {
      localStorage.setItem(KEY, '1')
      setOpen(false)
    },
  }
}
