import { LiveKnowledgePage } from '@/components/dave/live/live-records'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Knowledge & Architecture' }

export default async function Page() {
  await requireProductPath('dave_doctor')
  return <LiveKnowledgePage />
}
