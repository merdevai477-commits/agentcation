import { LiveProjectsPage } from '@/components/dave/live/live-projects'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Repositories' }

export default async function ReposRoute() {
  await requireProductPath('dave_doctor')
  return <LiveProjectsPage />
}
