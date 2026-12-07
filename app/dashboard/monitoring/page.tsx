import { LiveMonitoringPage } from '@/components/dave/live/live-monitoring'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Monitoring' }

export default async function Page() {
  await requireProductPath('dave_doctor')
  return <LiveMonitoringPage />
}
