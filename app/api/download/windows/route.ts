import { publicOrigin } from '@/lib/server/dave/http'
import { getLatestWindowsRelease } from '@/lib/server/desktop-release'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Redirects straight to the latest Windows NSIS installer (.exe) on GitHub Releases. */
export async function GET(req: Request) {
  const release = await getLatestWindowsRelease()
  if (!release) {
    return Response.redirect(`${publicOrigin(req)}/download?status=unavailable`, 302)
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: release.downloadUrl,
      'Cache-Control': 'no-store',
    },
  })
}
