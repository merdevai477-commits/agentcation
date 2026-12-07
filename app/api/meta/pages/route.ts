import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { listAssignedInstagramAccounts, listManagedPages } from '@/lib/server/meta-graph'
import { clearOauthCookies, readPickToken } from '@/lib/server/meta-oauth'
import { saveInstagramAccount, saveManagedPage } from '@/lib/server/meta-page'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Choices from a connect that found more than one account. Never returns a token. */
export async function GET(req: Request) {
  try {
    await requireUserContext()
    const platform = new URL(req.url).searchParams.get('platform') === 'instagram' ? 'instagram' : 'messenger'
    const token = readPickToken(req.headers.get('cookie'))
    if (!token) return Response.json({ success: true, pages: [] })

    if (platform === 'instagram') {
      const accounts = await listAssignedInstagramAccounts(token)
      return Response.json({
        success: true,
        pages: accounts.map((a) => ({ id: a.id, name: a.username || a.id, instagramUsername: a.username || null })),
      })
    }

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
    if (!token) throw Object.assign(new Error('The chooser expired. Connect again.'), { status: 400 })

    const body = (await req.json().catch(() => ({}))) as { pageId?: unknown; platform?: unknown }
    const pageId = typeof body.pageId === 'string' ? body.pageId : ''
    if (!pageId) throw Object.assign(new Error('pageId is required'), { status: 400 })
    const platform = body.platform === 'instagram' ? 'instagram' : 'messenger'

    let subscribed = true
    if (platform === 'instagram') {
      const accounts = await listAssignedInstagramAccounts(token)
      const account = accounts.find((a) => a.id === pageId)
      if (!account) throw Object.assign(new Error('That Instagram account is not on this login'), { status: 404 })
      ;({ subscribed } = await saveInstagramAccount(userId, organizationId, account, token))
    } else {
      const pages = await listManagedPages(token)
      const page = pages.find((p) => p.id === pageId)
      if (!page) throw Object.assign(new Error('That Facebook Page is not on this login'), { status: 404 })
      ;({ subscribed } = await saveManagedPage(userId, organizationId, page))
    }

    const res = Response.json({ success: true, subscribed })
    for (const cookie of clearOauthCookies()) res.headers.append('Set-Cookie', cookie)
    return res
  } catch (err) {
    return jsonError(err)
  }
}
