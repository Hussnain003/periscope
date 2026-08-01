import { Screen } from '@/components/Screen'
import { MAX_STEPS, MODEL } from '@/lib/config'
import { listThreads } from '@/lib/db'

// The thread list is read per request — there is nothing to cache, the whole
// page is one live conversation.
export const dynamic = 'force-dynamic'

export default async function Page() {
  return <Screen model={MODEL} maxSteps={MAX_STEPS} initialThreads={(await listThreads()) ?? []} />
}
