import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { requireGithubApp } from '@/lib/server/dave/github'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Sends the signed-in user to GitHub to install the Dave Doctor app on their repositories. */
export async function GET() {
  try {
    await requireUserContext()
    const { slug } = requireGithubApp()
    return Response.redirect(`https://github.com/apps/${encodeURIComponent(slug)}/installations/new`, 302)
  } catch (err) {
    return jsonError(err)
  }
}
