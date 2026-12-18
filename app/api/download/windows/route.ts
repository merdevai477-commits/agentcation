import { publicOrigin } from '@/lib/server/dave/http'
import { getLatestWindowsRelease } from '@/lib/server/desktop-release'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Streams the latest Windows NSIS installer (.exe) directly from agintication.com
 * so the user's browser downloads straight from our domain without ever visiting GitHub.
 */
export async function GET(req: Request) {
  const release = await getLatestWindowsRelease()
  if (!release) {
    return Response.redirect(`${publicOrigin(req)}/download?status=unavailable`, 302)
  }

  const upstream = await fetch(release.downloadUrl, {
    headers: { 'User-Agent': 'Agentication-Web' },
    redirect: 'follow',
  })
  if (!upstream.ok || !upstream.body) {
    return Response.redirect(`${publicOrigin(req)}/download?status=unavailable`, 302)
  }

  const headers = new Headers({
    'Content-Type': 'application/vnd.microsoft.portable-executable',
    'Content-Disposition': `attachment; filename="${release.fileName.replace(/"/g, '')}"`,
    'Cache-Control': 'public, max-age=300',
  })
  const len = upstream.headers.get('content-length')
  if (len) headers.set('Content-Length', len)

  return new Response(upstream.body, { status: 200, headers })
}
