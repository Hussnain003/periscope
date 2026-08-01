'use client'

import { useState } from 'react'
import type { ToolRun } from '@/lib/use-chat'
import { cn } from '@/lib/utils'

/**
 * One tool call, as one line.
 *
 * These are the receipts, and there can be a dozen of them per run, so they are
 * a list and not a stack of cards: verb, subject, duration, aligned in columns.
 * Click one open to read exactly what came back.
 */

const VERBS: Record<string, string> = {
  web_search: 'Searched',
  read_page: 'Read',
  browse: 'Browsed',
  save_teardown: 'Tore down',
}

function subject(tool: ToolRun): string {
  const args = tool.args ?? {}
  if (typeof args.query === 'string') return args.query
  if (typeof args.company === 'string') return args.company
  const parts: string[] = []
  if (typeof args.url === 'string') parts.push(args.url.replace(/^https?:\/\/(www\.)?/, ''))
  if (typeof args.action === 'string') parts.push([args.action, args.target].filter(Boolean).join(' '))
  return parts.join(' · ') || tool.name
}

export function ToolCard({ tool }: { tool: ToolRun }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group flex w-full items-baseline gap-3 py-2 text-left text-sm"
      >
        <span
          className={cn(
            'w-20 shrink-0 font-mono text-[0.7rem] uppercase tracking-[0.12em]',
            tool.status === 'fail' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {VERBS[tool.name] ?? tool.name}
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate transition-colors',
            tool.status === 'running' ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {subject(tool)}
        </span>
        <span className="shrink-0 font-mono text-[0.7rem] text-muted-foreground">
          {tool.status === 'running' ? 'running' : tool.ms != null ? `${(tool.ms / 1000).toFixed(1)}s` : ''}
        </span>
      </button>
      {open && (
        <p className="max-h-44 overflow-y-auto whitespace-pre-wrap pb-3 pl-[5.75rem] font-mono text-[0.7rem] leading-[1.6] text-muted-foreground">
          {tool.preview || 'no result yet'}
        </p>
      )}
    </div>
  )
}
