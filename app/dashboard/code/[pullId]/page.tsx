import { RemovedSample } from '@/components/dave/live/live-records'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Pull request' }

export default async function Page({ params }: { params: Promise<{ pullId: string }> }) {
  await requireProductPath('dave_doctor')
  await params
  return <RemovedSample back="/dashboard/code" />
}
