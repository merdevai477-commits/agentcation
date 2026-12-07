import { LiveProjectDetail } from '@/components/dave/live/live-projects'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Project' }

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  await requireProductPath('dave_doctor')
  const { projectId } = await params
  return <LiveProjectDetail projectId={projectId} />
}
