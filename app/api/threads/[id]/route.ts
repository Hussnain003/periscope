import { deleteThread, listMessages } from '@/lib/db'
import { closeSession } from '@/lib/browser/session'
import { forgetThread } from '@/lib/agent'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params
  return Response.json({ messages: await listMessages(id) })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params
  // The thread's browser session goes with it — otherwise it keeps billing
  // until the provider's own timeout notices. This request rarely lands on the
  // instance that opened the session, which is why `closeSession` can stop one
  // it has never seen.
  await closeSession(id)
  await forgetThread(id)
  await deleteThread(id)
  return Response.json({ ok: true })
}
