import { SignIn } from '@clerk/nextjs'
import { headers } from 'next/headers'
import { AuthShell } from '@/components/auth-shell'
import { DesktopSignInBanner } from '@/components/desktop-signin-banner'
import { clerkAppearance } from '@/lib/clerk-appearance'
import { DESKTOP_UA_PREFIX, validateSafeRelativePath } from '@/lib/desktop-constants'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect_url?: string }>
}) {
  const ua = (await headers()).get('user-agent') ?? ''
  const { redirect_url } = await searchParams
  // Only the desktop handshake may override the post-sign-in destination.
  const safe = validateSafeRelativePath(redirect_url, '')
  const redirectUrl = safe.startsWith('/auth/desktop-complete') ? safe : '/onboarding'

  return (
    <AuthShell eyebrow="SIGN IN · AGENT WORKSPACE">
      <DesktopSignInBanner initialIsDesktop={ua.includes(DESKTOP_UA_PREFIX)} />
      <SignIn
        appearance={{
          ...clerkAppearance,
          elements: {
            ...clerkAppearance.elements,
            // Logo already shown in AuthShell — avoid duplicate mark inside Clerk header
            logoBox: 'hidden',
            logoImage: 'hidden',
          },
        }}
        routing="path"
        path="/sign-in"
        signUpUrl="/sign-up"
        forceRedirectUrl={redirectUrl}
      />
    </AuthShell>
  )
}
