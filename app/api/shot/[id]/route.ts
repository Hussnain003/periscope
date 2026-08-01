import { getShot } from '@/lib/shots'

export const runtime = 'nodejs'

/** Screenshots taken during a run, served by id. See lib/shots.ts for why. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const shot = getShot(id)
  if (!shot) return new Response('gone', { status: 404 })

  return new Response(new Uint8Array(shot.bytes), {
    headers: {
      'Content-Type': shot.contentType,
      // Immutable: an id is minted per capture and never re-points.
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}
