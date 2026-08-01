import { createThread, listThreads } from '@/lib/db'

export const runtime = 'nodejs'

export async function GET() {
  const threads = await listThreads()
  // `persisted: false` tells the client its threads live only in this tab, so
  // it must not replace them with an empty server list.
  return Response.json({ threads: threads ?? [], persisted: threads !== null })
}

export async function POST(req: Request) {
  const { title } = (await req.json().catch(() => ({}))) as { title?: string }
  const thread = await createThread(title?.trim() || 'New teardown')
  if (!thread) {
    return Response.json({ error: 'Could not create a thread — is Supabase configured?' }, { status: 503 })
  }
  return Response.json({ thread })
}
