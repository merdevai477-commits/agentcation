import { IncidentDetailPage } from '@/components/dave/pages/incidents-page'
import { LiveIncidentDetailPage } from '@/components/dave/live/live-incidents'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Incident' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function Page({ params }: { params: Promise<{ incidentId: string }> }) {
  await requireProductPath('dave_doctor')
  const { incidentId } = await params
  // Live incidents use database UUIDs; sample fixtures use readable ids
  return UUID.test(incidentId) ? (
    <LiveIncidentDetailPage incidentId={incidentId} />
  ) : (
    <IncidentDetailPage incidentId={incidentId} />
  )
}
