import { LiveCodePage } from '@/components/dave/live/live-records'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Code & Pull Requests' }

export default async function Page() {
  await requireProductPath('dave_doctor')
  return <LiveCodePage />
}
