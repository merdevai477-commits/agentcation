import { SignUp } from '@clerk/nextjs'
import { headers } from 'next/headers'
import { AuthShell } from '@/components/auth-shell'
import { DesktopSignInBanner } from '@/components/desktop-signin-banner'
import { clerkAppearance } from '@/lib/clerk-appearance'
import { DESKTOP_UA_PREFIX } from '@/lib/desktop-constants'

export default async function SignUpPage() {
  const ua = (await headers()).get('user-agent') ?? ''

  return (
    <AuthShell eyebrow="CREATE ACCESS · AGENT WORKSPACE">
      <DesktopSignInBanner initialIsDesktop={ua.includes(DESKTOP_UA_PREFIX)} />
      <SignUp
        appearance={{
          ...clerkAppearance,
          elements: {
            ...clerkAppearance.elements,
            logoBox: 'hidden',
            logoImage: 'hidden',
          },
        }}
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        fallbackRedirectUrl="/onboarding"
      />
    </AuthShell>
  )
}
