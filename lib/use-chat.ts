'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ledger, Shot, StreamEvent, Teardown } from './events'

/**
 * The client half of the harness: post a message, read the SSE stream, and keep
 * one array of turns in sync with it.
 *
 * Only `lib/events` is shared with the server — this file never imports
 * anything that touches a key.
 */

export type ToolRun = {
  id: string
  name: string
  args: Record<string, unknown>
  status: 'running' | 'ok' | 'fail'
  preview?: string
  ms?: number
}

export type Turn = {
  id: string
  role: 'user' | 'assistant'
  text: string
  tools: ToolRun[]
  shots: Shot[]
  teardowns: Teardown[]
  notices: string[]
  ledger?: Ledger
  error?: string
}

/** A row as it comes back from Supabase — see MessageMeta in lib/db.ts. */
type StoredMessage = {
  role: Turn['role']
  content: string
  meta?: {
    tools?: { name: string; args: Record<string, unknown>; preview: string; ms: number; ok: boolean }[]
    shots?: Shot[]
    teardowns?: Teardown[]
    ledger?: Ledger
  }
}

const blankTurn = (role: Turn['role'], text = ''): Turn => ({
  id: crypto.randomUUID(),
  role,
  text,
  tools: [],
  shots: [],
  teardowns: [],
  notices: [],
})

export function useChat(threadId: string | null) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [running, setRunning] = useState(false)
  const [liveUrl, setLiveUrl] = useState<string | null>(null)
  const [pageUrl, setPageUrl] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  /**
   * A thread this app just created, claimed BEFORE its id reaches state.
   *
   * Otherwise the effect below sees a new `threadId`, reads it as "the user
   * switched threads", and clears the turn that is mid-stream. That is how the
   * first message of a session used to vanish: the run really happened, the
   * transcript just threw every event away. Claiming has to be synchronous and
   * has to happen before `setActiveId`, or the race is still there.
   */
  const fresh = useRef<string | null>(null)
  const claim = useCallback((id: string) => {
    fresh.current = id
  }, [])

  // Switching threads replays what Supabase has. Tool results are not replayed —
  // they were context for the model, not for the reader.
  useEffect(() => {
    if (threadId && threadId === fresh.current) {
      fresh.current = null
      return
    }
    abort.current?.abort()
    setTurns([])
    setLiveUrl(null)
    setPageUrl(null)
    if (!threadId) return

    let cancelled = false
    fetch(`/api/threads/${threadId}`)
      .then((r) => r.json())
      .then((body: { messages?: StoredMessage[] }) => {
        if (cancelled) return
        setTurns(
          (body.messages ?? []).map((m) => ({
            ...blankTurn(m.role, m.content),
            tools: (m.meta?.tools ?? []).map((t, i) => ({
              id: `${m.role}-${i}`,
              name: t.name,
              args: t.args,
              status: t.ok ? 'ok' : 'fail',
              preview: t.preview,
              ms: t.ms,
            })),
            shots: m.meta?.shots ?? [],
            teardowns: m.meta?.teardowns ?? [],
            ledger: m.meta?.ledger,
          })),
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [threadId])

  /** Mutate the assistant turn currently being written. */
  const patch = useCallback((fn: (turn: Turn) => Turn) => {
    setTurns((prev) => {
      if (!prev.length) return prev
      const next = prev.slice()
      next[next.length - 1] = fn(next[next.length - 1])
      return next
    })
  }, [])

  const apply = useCallback(
    (event: StreamEvent) => {
      switch (event.type) {
        case 'token':
          return patch((t) => ({ ...t, text: t.text + event.text }))
        case 'tool_start':
          return patch((t) => ({
            ...t,
            tools: [...t.tools, { id: event.id, name: event.name, args: event.args, status: 'running' }],
          }))
        case 'tool_end':
          return patch((t) => ({
            ...t,
            tools: t.tools.map((tool) =>
              tool.id === event.id
                ? { ...tool, status: event.ok ? 'ok' : 'fail', preview: event.preview, ms: event.ms }
                : tool,
            ),
          }))
        case 'shot':
          return patch((t) => ({ ...t, shots: [...t.shots, event.shot] }))
        case 'teardown':
          return patch((t) => ({ ...t, teardowns: [...t.teardowns, event.teardown] }))
        case 'notice':
          return patch((t) => ({ ...t, notices: [...t.notices, event.text] }))
        case 'ledger':
          return patch((t) => ({ ...t, ledger: event.ledger }))
        case 'error':
          return patch((t) => ({ ...t, error: event.text }))
        case 'browser':
          setLiveUrl(event.liveUrl)
          if (event.pageUrl) setPageUrl(event.pageUrl)
          return
      }
    },
    [patch],
  )

  const send = useCallback(
    /** `intoThread` is for a thread created by this same submit — see `claim`. */
    async (message: string, intoThread?: string) => {
      const id = intoThread ?? threadId
      if (!id || !message.trim() || running) return
      setRunning(true)
      setTurns((prev) => [...prev, blankTurn('user', message), blankTurn('assistant')])

      const controller = new AbortController()
      abort.current = controller

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ threadId: id, message }),
          signal: controller.signal,
        })
        if (!res.ok || !res.body) throw new Error(`Chat failed with ${res.status}`)

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          // SSE frames are separated by a blank line; a partial frame stays in
          // the buffer until the rest of it arrives.
          const frames = buffer.split('\n\n')
          buffer = frames.pop() ?? ''
          for (const frame of frames) {
            const line = frame.trim()
            if (!line.startsWith('data:')) continue
            apply(JSON.parse(line.slice(5)) as StreamEvent)
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          patch((t) => ({ ...t, error: (err as Error).message }))
        }
      } finally {
        setRunning(false)
        setLiveUrl(null)
        abort.current = null
      }
    },
    [threadId, running, apply, patch],
  )

  /** Stop the run. Aborting the fetch drops the connection, which the route
   *  reads as "the client went away" and unwinds the agent. */
  const stop = useCallback(() => abort.current?.abort(), [])

  return { turns, running, liveUrl, pageUrl, send, stop, claim }
}
