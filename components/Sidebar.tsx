'use client'

import { Plus, Trash2 } from 'lucide-react'
import type { ThreadRow } from '@/lib/events'
import { cn } from '@/lib/utils'
import { Mark } from './Mark'

/**
 * Quiet by design.
 *
 * Navigation you use once a session should not be the loudest thing on the
 * page, so there is no filled button, no boxed statistics and no second accent
 * colour here — just the mark, a list, and one line of help at the bottom.
 */
export function Sidebar({
  threads,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onHelp,
}: {
  threads: ThreadRow[]
  activeId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onHelp: () => void
}) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border md:flex">
      <div className="flex items-center gap-2.5 px-6 pb-7 pt-6">
        <Mark className="size-[18px] text-primary" />
        <span className="font-display text-[1.05rem] font-semibold tracking-tight">Periscope</span>
      </div>

      <button
        type="button"
        onClick={onNew}
        className="mx-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
      >
        <Plus className="size-4" />
        New teardown
      </button>

      <nav className="mt-6 min-h-0 flex-1 overflow-y-auto px-3">
        <p className="label px-3 pb-2">recent</p>
        {threads.length === 0 && <p className="px-3 py-1 text-sm text-muted-foreground">Nothing yet.</p>}
        {threads.map((thread) => (
          <div
            key={thread.id}
            className={cn(
              'group flex items-center rounded-lg transition-colors',
              thread.id === activeId ? 'bg-accent/70' : 'hover:bg-accent/40',
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(thread.id)}
              className={cn(
                'min-w-0 flex-1 truncate px-3 py-2 text-left text-sm',
                thread.id === activeId ? 'text-foreground' : 'text-muted-foreground',
              )}
              title={thread.title}
            >
              {thread.title}
            </button>
            <button
              type="button"
              onClick={() => onDelete(thread.id)}
              className="px-2.5 py-2 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
              aria-label={`Delete ${thread.title}`}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </nav>

      <button
        type="button"
        onClick={onHelp}
        className="border-t border-border px-6 py-4 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        How Periscope works
      </button>
    </aside>
  )
}
