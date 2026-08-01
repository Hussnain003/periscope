import 'server-only'
import { uploadShot } from './db'

/**
 * Where a screenshot goes.
 *
 * Never into the transcript: a JPEG inlined as a data URI is ~100KB of base64
 * per frame on a stream that is otherwise text. The tool emits a URL instead.
 *
 * Supabase Storage first, so a saved teardown still shows the page it was built
 * from months later. The in-memory copy is the fallback for a run with no
 * Supabase configured, and is bounded by count — the oldest is evicted, which
 * stops a long session pinning megabytes of pictures nobody will scroll back to.
 */

const MAX_SHOTS = 40

const shots = new Map<string, { bytes: Buffer; contentType: string }>()

export async function putShot(bytes: Buffer): Promise<{ id: string; src: string }> {
  const id = crypto.randomUUID()

  shots.set(id, { bytes, contentType: 'image/jpeg' })
  while (shots.size > MAX_SHOTS) {
    const oldest = shots.keys().next().value
    if (oldest === undefined) break
    shots.delete(oldest)
  }

  const url = await uploadShot(bytes, id)
  return { id, src: url ?? `/api/shot/${id}` }
}

export function getShot(id: string) {
  return shots.get(id)
}
