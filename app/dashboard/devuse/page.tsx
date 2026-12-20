import { currentUser } from '@clerk/nextjs/server'
import { DevusePage } from '@/components/devuse/devuse-page'
import { readOnboardingProfile } from '@/lib/onboarding'

export const metadata = {
  title: 'Devuse',
}

export default async function DashboardDevusePage() {
  const user = await currentUser()
  const profile = readOnboardingProfile(user?.unsafeMetadata as Record<string, unknown>)
  const variant = profile?.productPath === 'dave_doctor' ? 'dave' : 'bizniz'

  return <DevusePage variant={variant} />
}
