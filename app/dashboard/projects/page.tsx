import { LiveProjectsPage } from '@/components/dave/live/live-projects'
import { requireProductPath } from '@/lib/dave/guard'

export const metadata = { title: 'Projects' }

export default async function Page() {
  await requireProductPath('dave_doctor')
  return <LiveProjectsPage />
}
