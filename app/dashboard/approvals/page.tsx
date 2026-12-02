import { ApprovalsSwitch } from '@/components/dave/live/live-switch'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Approvals' }

export default async function ApprovalsRoute() {
  await requireProductPath('dave_doctor')
  return <ApprovalsSwitch />
}
