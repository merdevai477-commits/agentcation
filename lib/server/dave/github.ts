import { createPrivateKey, createSign } from 'node:crypto'

const API = 'https://api.github.com'

export type GithubAppConfig = {
  appId: string
  slug: string
  privateKey: string
  clientId: string
  clientSecret: string
}

export function githubAppConfig(): GithubAppConfig | null {
  const appId = process.env.GITHUB_APP_ID?.trim()
  const slug = process.env.GITHUB_APP_SLUG?.trim()
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.trim()
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim()
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim()
  if (!appId || !slug || !privateKey || !clientId || !clientSecret) return null
  // Env vars often store the PEM with literal "\n"
  return { appId, slug, clientId, clientSecret, privateKey: privateKey.replace(/\\n/g, '\n') }
}

export function requireGithubApp(): GithubAppConfig {
  const cfg = githubAppConfig()
  if (!cfg) {
    throw Object.assign(
      new Error('GitHub App is not configured on this deployment (GITHUB_APP_* env vars)'),
      { status: 503 },
    )
  }
  return cfg
}

function appJwt(cfg: GithubAppConfig) {
  const now = Math.floor(Date.now() / 1000)
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iat: now - 60, exp: now + 540, iss: cfg.appId })}`
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(createPrivateKey(cfg.privateKey))
    .toString('base64url')
  return `${unsigned}.${signature}`
}

export class GithubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

async function gh<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'agentication-dave-doctor',
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  })
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => ({}))) as T & { message?: string }
  if (!res.ok) {
    throw new GithubError(`GitHub ${res.status}: ${data?.message || res.statusText}`, res.status)
  }
  return data
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>()

export async function installationToken(installationId: string) {
  const cached = tokenCache.get(installationId)
  if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached.token
  const cfg = requireGithubApp()
  const data = await gh<{ token: string; expires_at: string }>(
    `/app/installations/${installationId}/access_tokens`,
    appJwt(cfg),
    { method: 'POST' },
  )
  tokenCache.set(installationId, { token: data.token, expiresAt: new Date(data.expires_at).getTime() })
  return data.token
}

export async function getInstallation(installationId: string) {
  const cfg = requireGithubApp()
  return gh<{ id: number; account: { login: string; type: string } | null }>(
    `/app/installations/${installationId}`,
    appJwt(cfg),
  )
}

/** Exchanges the OAuth code GitHub sends after install and checks the user can see that installation. */
export async function userOwnsInstallation(code: string, installationId: string) {
  const cfg = requireGithubApp()
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code }),
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string }
  if (!data.access_token) {
    throw new GithubError(`GitHub OAuth failed: ${data.error_description || res.statusText}`, 400)
  }
  const list = await gh<{ installations: { id: number }[] }>('/user/installations?per_page=100', data.access_token)
  return list.installations.some((i) => String(i.id) === String(installationId))
}

export type GithubRepo = {
  id: number
  full_name: string
  default_branch: string
  private: boolean
}

export async function listInstallationRepos(installationId: string) {
  const token = await installationToken(installationId)
  const repos: GithubRepo[] = []
  for (let page = 1; page <= 5; page++) {
    const data = await gh<{ repositories: GithubRepo[] }>(
      `/installation/repositories?per_page=100&page=${page}`,
      token,
    )
    repos.push(...data.repositories)
    if (data.repositories.length < 100) break
  }
  return repos
}

const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/')

export async function getTreePaths(installationId: string, fullName: string, ref: string) {
  const token = await installationToken(installationId)
  const data = await gh<{ tree: { path: string; type: string }[] }>(
    `/repos/${fullName}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    token,
  )
  return data.tree.filter((t) => t.type === 'blob').map((t) => t.path)
}

export async function getFile(installationId: string, fullName: string, path: string, ref: string) {
  const token = await installationToken(installationId)
  const data = await gh<{ content?: string; encoding?: string; sha: string; size: number }>(
    `/repos/${fullName}/contents/${enc(path)}?ref=${encodeURIComponent(ref)}`,
    token,
  )
  if (!data.content || data.encoding !== 'base64') return null
  return { sha: data.sha, text: Buffer.from(data.content, 'base64').toString('utf8') }
}

export type GithubCommit = { sha: string; message: string; author: string; date: string; url: string }

export async function recentCommits(installationId: string, fullName: string, path: string, ref: string) {
  const token = await installationToken(installationId)
  const data = await gh<
    {
      sha: string
      html_url: string
      commit: { message: string; author: { name?: string; date?: string } | null }
    }[]
  >(`/repos/${fullName}/commits?sha=${encodeURIComponent(ref)}&path=${encodeURIComponent(path)}&per_page=3`, token)
  return data.map<GithubCommit>((c) => ({
    sha: c.sha.slice(0, 7),
    message: c.commit.message.split('\n')[0].slice(0, 200),
    author: c.commit.author?.name || 'unknown',
    date: c.commit.author?.date || '',
    url: c.html_url,
  }))
}

export type FileEdit = { find: string; replace: string }
export type FileChange = { path: string; edits: FileEdit[] }

/** Applies find/replace edits; every `find` must match exactly once so a stale proposal can't land in the wrong place. */
export function applyEdits(text: string, edits: FileEdit[]) {
  let out = text
  for (const e of edits) {
    if (!e.find) throw new Error('Empty find string')
    const first = out.indexOf(e.find)
    if (first === -1) throw new Error('Edit no longer matches the file')
    if (out.indexOf(e.find, first + 1) !== -1) throw new Error('Edit matches more than one place')
    out = out.slice(0, first) + e.replace + out.slice(first + e.find.length)
  }
  return out
}

/** Creates a branch from the default branch, commits each file, and opens a Draft PR (falls back to a normal PR when drafts are unavailable). */
export async function openFixPullRequest(opts: {
  installationId: string
  fullName: string
  baseBranch: string
  branch: string
  title: string
  body: string
  changes: FileChange[]
}) {
  const { installationId, fullName, baseBranch, branch, title, body, changes } = opts
  const token = await installationToken(installationId)
  const ref = await gh<{ object: { sha: string } }>(
    `/repos/${fullName}/git/ref/heads/${enc(baseBranch)}`,
    token,
  )
  await gh(`/repos/${fullName}/git/refs`, token, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }),
  })

  for (const change of changes) {
    const file = await getFile(installationId, fullName, change.path, branch)
    if (!file) throw new Error(`Cannot read ${change.path}`)
    const next = applyEdits(file.text, change.edits)
    await gh(`/repos/${fullName}/contents/${enc(change.path)}`, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `fix: ${title}`.slice(0, 120) + `\n\nProposed by Dave Doctor (${change.path})`,
        content: Buffer.from(next, 'utf8').toString('base64'),
        sha: file.sha,
        branch,
      }),
    })
  }

  const create = (draft: boolean) =>
    gh<{ number: number; html_url: string; draft?: boolean }>(`/repos/${fullName}/pulls`, token, {
      method: 'POST',
      body: JSON.stringify({ title, head: branch, base: baseBranch, body, draft }),
    })
  try {
    return await create(true)
  } catch (err) {
    if (err instanceof GithubError && err.status === 422 && /draft/i.test(err.message)) {
      return create(false)
    }
    throw err
  }
}
