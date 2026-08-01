import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Ledger, Shot, Teardown, ThreadRow } from './events'

/**
 * Supabase holds the transcript: threads, the messages in them, and what each
 * assistant turn cost. The service-role key never leaves the server — see
 * supabase/migrations/ for why that means RLS with zero policies.
 *
 * Persistence is best-effort on purpose. If the tables are missing or the
 * project is unreachable, chat still works; you just lose history. A research
 * run that already spent money must not fail on a bookkeeping write.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const key = process.env.SUPABASE_SECRET_ROLE_KEY ?? ''

export const dbConfigured = Boolean(url && key)

const db = dbConfigured ? createClient(url, key, { auth: { persistSession: false } }) : null

export type { ThreadRow }

const SHOT_BUCKET = 'periscope-shots'
let bucketReady: Promise<void> | null = null

/**
 * Screenshots go to Supabase Storage, not into the SSE stream and not only into
 * a Map in this process.
 *
 * A teardown persists, so its evidence has to as well: an in-memory screenshot
 * dies with the next deploy and the saved card comes back with a broken image
 * where the competitor's hero used to be. The bucket is created on first use,
 * so there is still no setup step.
 *
 * Returns null when storage is unavailable — the caller then serves the bytes
 * from memory for the life of the process.
 */
export async function uploadShot(bytes: Buffer, id: string): Promise<string | null> {
  if (!db) return null
  try {
    bucketReady ??= db.storage
      .createBucket(SHOT_BUCKET, { public: true })
      .then(() => undefined)
      // "Already exists" is the normal case after the very first run.
      .catch(() => undefined)
    await bucketReady

    const path = `${id}.jpg`
    const { error } = await db.storage
      .from(SHOT_BUCKET)
      .upload(path, bytes, { contentType: 'image/jpeg', upsert: true })
    if (error) return warn('uploadShot', error), null

    return db.storage.from(SHOT_BUCKET).getPublicUrl(path).data.publicUrl
  } catch (error) {
    return warn('uploadShot', error), null
  }
}

/**
 * Which cloud browser session a thread has open.
 *
 * The session object itself lives in a Map inside whichever process opened it,
 * which is fine right up until the process that has to close it is a different
 * one — a delete arriving at another instance, or a deploy that replaced the one
 * holding the handle. Stopping a session over Hyperbrowser's API needs nothing
 * but its id, so the id is what gets written down. A row here means "this may
 * still be billing"; the absence of one means nothing is owed.
 */
export async function rememberBrowserSession(threadId: string, sessionId: string): Promise<void> {
  if (!db) return
  const { error } = await db
    .from('periscope_browser_sessions')
    .upsert({ thread_id: threadId, session_id: sessionId, opened_at: new Date().toISOString() })
  if (error) warn('rememberBrowserSession', error)
}

export async function browserSessionFor(threadId: string): Promise<string | null> {
  if (!db) return null
  const { data, error } = await db
    .from('periscope_browser_sessions')
    .select('session_id')
    .eq('thread_id', threadId)
    .maybeSingle()
  if (error) return warn('browserSessionFor', error), null
  return data?.session_id ?? null
}

export async function forgetBrowserSession(threadId: string): Promise<void> {
  if (!db) return
  const { error } = await db.from('periscope_browser_sessions').delete().eq('thread_id', threadId)
  if (error) warn('forgetBrowserSession', error)
}

/** What the UI needs to replay a finished assistant turn. */
export type MessageMeta = {
  tools?: { name: string; args: Record<string, unknown>; preview: string; ms: number; ok: boolean }[]
  shots?: Shot[]
  teardowns?: Teardown[]
  ledger?: Ledger
}

export type MessageRow = {
  id: string
  role: 'user' | 'assistant'
  content: string
  meta: MessageMeta
  created_at: string
}

function warn(where: string, error: unknown) {
  console.warn(`[periscope] ${where} failed — history is off for this request.`, error)
}

/** null means history is unavailable (no Supabase, or the tables are not there yet). */
export async function listThreads(): Promise<ThreadRow[] | null> {
  if (!db) return null
  const { data, error } = await db
    .from('periscope_threads')
    .select('id, title, updated_at')
    .order('updated_at', { ascending: false })
    .limit(50)
  if (error) return warn('listThreads', error), null
  return data ?? []
}

export async function createThread(title: string): Promise<ThreadRow | null> {
  if (!db) return null
  const { data, error } = await db
    .from('periscope_threads')
    .insert({ title: title.slice(0, 80) })
    .select('id, title, updated_at')
    .single()
  if (error) return warn('createThread', error), null
  return data
}

export async function deleteThread(id: string): Promise<void> {
  if (!db) return
  const { error } = await db.from('periscope_threads').delete().eq('id', id)
  if (error) warn('deleteThread', error)
}

/**
 * Name an untouched thread after its first question. Threads are created before
 * anything is typed, so this is what turns "New teardown" in the sidebar into
 * something you can find again. The default title is matched exactly, so a
 * thread the user renamed is never overwritten.
 */
export async function titleFromFirstMessage(threadId: string, text: string): Promise<void> {
  if (!db) return
  const { error } = await db
    .from('periscope_threads')
    .update({ title: text.replace(/\s+/g, ' ').slice(0, 80) })
    .eq('id', threadId)
    .eq('title', 'New teardown')
  if (error) warn('titleFromFirstMessage', error)
}

export async function listMessages(threadId: string): Promise<MessageRow[]> {
  if (!db) return []
  const { data, error } = await db
    .from('periscope_messages')
    .select('id, role, content, meta, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
  if (error) return warn('listMessages', error), []
  return (data ?? []) as MessageRow[]
}

export async function saveMessage(
  threadId: string,
  role: 'user' | 'assistant',
  content: string,
  meta: MessageMeta = {},
): Promise<void> {
  if (!db) return
  const { error } = await db.from('periscope_messages').insert({ thread_id: threadId, role, content, meta })
  if (error) return warn('saveMessage', error)
  // Bumping updated_at is what orders the thread list by recency.
  await db.from('periscope_threads').update({ updated_at: new Date().toISOString() }).eq('id', threadId)
}
