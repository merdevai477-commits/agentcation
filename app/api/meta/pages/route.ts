import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { listManagedPages } from '@/lib/server/meta-graph'
import { readPickToken } from '@/lib/server/meta-oauth'
import { saveManagedPage } from '@/lib/server/meta-page'
import { clearOauthCookies } from '@/lib/server/meta-oauth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    await requireUserContext()
    const token = readPickToken(req.headers.get('cookie'))
    if (!token) return Response.json({ success: true, pages: [] })
    const pages = await listManagedPages(token)
    return Response.json({
      success: true,
      pages: pages.map((p) => ({
        id: p.id,
        name: p.name,
        instagramUsername: p.instagram_business_account?.username || null,
      })),
    })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(req: Request) {
  try {
    const { userId, organizationId } = await requireUserContext()
    const token = readPickToken(req.headers.get('cookie'))
    if (!token) throw Object.assign(new Error('The page chooser expired. Connect again.'), { status: 400 })
    const body = (await req.json().catch(() => ({}))) as { pageId?: unknown }
    const pageId = typeof body.pageId === 'string' ? body.pageId : ''
    if (!pageId) throw Object.assign(new Error('pageId is required'), { status: 400 })

    const pages = await listManagedPages(token)
    const page = pages.find((p) => p.id === pageId)
    if (!page) throw Object.assign(new Error('That Facebook Page is not available on this login'), { status: 404 })

    const { subscribed } = await saveManagedPage(userId, organizationId, page)
    const res = Response.json({ success: true, subscribed })
    for (const cookie of clearOauthCookies()) res.headers.append('Set-Cookie', cookie)
    return res
  } catch (err) {
    return jsonError(err)
  }
}
