'use client'

import { useState } from 'react'
import { ArrowUpRight, Check, Copy } from 'lucide-react'
import type { Shot, Teardown } from '@/lib/events'

/**
 * The deliverable, set as a document.
 *
 * Everything is one two-column grid — a label on the left, the finding on the
 * right, hairlines between — because that is how a brief is read: you scan the
 * left edge for the thing you need and stop there. The only element that breaks
 * the grid is their hero line, which is set large and in the serif on purpose.
 * It is a piece of copy, and copy read in small grey UI text does not feel like
 * something you have to beat.
 */
export function TeardownCard({ teardown, shot }: { teardown: Teardown; shot?: Shot }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card">
      {shot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shot.src}
          alt=""
          // A dead screenshot must not leave a broken-image icon in the middle
          // of the deliverable.
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
          className="h-44 w-full border-b border-border object-cover object-top"
        />
      )}

      <div className="px-6 py-7 sm:px-9 sm:py-9">
        <div className="flex items-baseline gap-3">
          <h2 className="font-display text-[1.75rem] leading-none tracking-[-0.02em]">{teardown.company}</h2>
          <a
            href={teardown.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-0.5 font-mono text-[0.7rem] text-muted-foreground transition-colors hover:text-primary"
          >
            {teardown.url.replace(/^https?:\/\/(www\.)?/, '')}
            <ArrowUpRight className="size-3" />
          </a>
          {/* The teardown's next stop is a doc or a Slack message, so it leaves
              as markdown rather than as a screenshot of a card. */}
          <CopyButton label="Copy brief" text={asMarkdown(teardown)} className="ml-auto" />
        </div>

        <blockquote className="mt-6 font-display text-[1.65rem] leading-[1.3] tracking-[-0.01em] sm:text-[2rem]">
          <span className="text-primary">“</span>
          {teardown.positioning}
          <span className="text-primary">”</span>
        </blockquote>

        <dl className="mt-9 space-y-5">
          <Row label="for">{teardown.audience}</Row>
          <Row label="ask">{teardown.offer}</Row>

          <Row label="pricing">
            {teardown.pricing.length === 0 ? (
              <span className="text-muted-foreground">Not published.</span>
            ) : (
              // Tier names run from "Free" to "Custom Agents (add-on)", so they
              // get their own line rather than a fixed-width column that wraps
              // a two-word label onto three.
              <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {teardown.pricing.map((tier) => (
                  <div key={tier.tier}>
                    <p className="label">{tier.tier}</p>
                    <p className="mt-1 font-display text-xl leading-tight">{tier.price}</p>
                    {tier.note && <p className="mt-1 text-muted-foreground">{tier.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </Row>

          {teardown.proof.length > 0 && <Row label="proof">{bullets(teardown.proof)}</Row>}
          {teardown.angles.length > 0 && <Row label="angles">{bullets(teardown.angles)}</Row>}
          {teardown.gaps.length > 0 && <Row label="gaps">{bullets(teardown.gaps)}</Row>}
        </dl>

        {teardown.counterHeadlines.length > 0 && (
          <section className="mt-9 border-t border-border pt-6">
            <p className="label">run this against them</p>
            <div className="mt-3">
              {teardown.counterHeadlines.map((line) => (
                <CopyLine key={line} text={line} />
              ))}
            </div>
          </section>
        )}

        <footer className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-4">
          <span className="label">read</span>
          {teardown.sources.map((src) => (
            <a
              key={src}
              href={src}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-[0.7rem] text-muted-foreground transition-colors hover:text-primary"
            >
              {src.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          ))}
        </footer>
      </div>
    </article>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1.5 border-t border-border pt-5 text-sm leading-[1.65] sm:grid-cols-[6rem_1fr]">
      <dt className="label pt-1">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

function bullets(items: string[]) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span className="select-none text-border">/</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

/** Copy is meant to be used, so every headline is one click from the clipboard. */
function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      }}
      className="group flex w-full items-start gap-4 border-b border-border py-3 text-left last:border-b-0"
    >
      <span className="font-display text-[1.05rem] leading-snug transition-colors group-hover:text-primary">
        {text}
      </span>
      <span className="ml-auto shrink-0 pt-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
        {copied ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
      </span>
    </button>
  )
}

function CopyButton({ label, text, className }: { label: string; text: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      }}
      className={`flex items-center gap-1.5 font-mono text-[0.7rem] text-muted-foreground transition-colors hover:text-foreground ${className ?? ''}`}
    >
      {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
      {copied ? 'copied' : label}
    </button>
  )
}

function asMarkdown(t: Teardown): string {
  const list = (label: string, items: string[]) =>
    items.length ? `\n**${label}**\n${items.map((i) => `- ${i}`).join('\n')}\n` : ''

  return [
    `# ${t.company} — teardown`,
    `${t.url}`,
    ``,
    `> ${t.positioning}`,
    ``,
    `**For:** ${t.audience}`,
    `**Ask:** ${t.offer}`,
    t.pricing.length
      ? `\n**Pricing**\n${t.pricing.map((p) => `- ${p.tier}: ${p.price}${p.note ? ` — ${p.note}` : ''}`).join('\n')}\n`
      : `\n**Pricing** — not published.\n`,
    list('Proof', t.proof),
    list('Angles', t.angles),
    list('Gaps', t.gaps),
    list('Headlines to run against them', t.counterHeadlines),
    `\n_Read: ${t.sources.join(', ')}_`,
  ].join('\n')
}
