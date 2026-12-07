import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/server/prisma'
import { decryptJson, encryptJson } from './crypto'
import { publicOrigin } from './http'

const AUTH_URL = 'https://backboard.railway.com/oauth/auth'
const TOKEN_URL = 'https://backboard.railway.com/oauth/token'
const ME_URL = 'https://backboard.railway.com/oauth/me'
const GQL_URL = 'https://backboard.railway.com/graphql/v2'
const SCOPES = 'openid email profile offline_access project:member'
const STATE_COOKIE = 'railway_oauth_state'
const VERIFIER_COOKIE = 'railway_oauth_verifier'

export type RailwaySecrets = {
  accessToken: string
  refreshToken?: string
  expiresAt: number
}

export type RailwayService = {
  id: string
  name: string
  environment: string | null
  deploymentId: string | null
  deploymentStatus: string | null
  deploymentAt: string | null
  url: string | null
}

export type RailwayLogLine = {
  timestamp: string | null
  message: string
  severity: string | null
}

export type RailwayProject = {
  id: string
  name: string
  workspaceId: string
  workspaceName: string
  services: RailwayService[]
}

type TokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

function oauthConfig() {
  const clientId = process.env.RAILWAY_OAUTH_CLIENT_ID?.trim()
  const clientSecret = process.env.RAILWAY_OAUTH_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

export function railwayOAuthConfigured() {
  return Boolean(oauthConfig())
}

export function requireRailwayOAuth() {
  const cfg = oauthConfig()
  if (!cfg) {
    throw Object.assign(new Error('Railway OAuth is not configured (RAILWAY_OAUTH_CLIENT_ID and RAILWAY_OAUTH_CLIENT_SECRET)'), {
      status: 503,
    })
  }
  return cfg
}

export function railwayRedirectUri(req: Request) {
  return `${publicOrigin(req)}/api/dave/railway/callback`
}

function signingKey() {
  const raw = process.env.DAVE_ENCRYPTION_KEY?.trim()
  if (!raw || raw.length < 32) {
    throw Object.assign(new Error('DAVE_ENCRYPTION_KEY is not configured (needs at least 32 characters)'), { status: 503 })
  }
  return raw
}

function cookie(name: string, value: string, maxAge: number) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`]
  if (process.env.NODE_ENV === 'production') parts.push('Secure')
  return parts.join('; ')
}

export function newRailwayState(userId: string) {
  const nonce = randomBytes(16).toString('hex')
  const exp = Date.now() + 10 * 60 * 1000
  const body = `${userId}.${nonce}.${exp}`
  const sig = createHmac('sha256', signingKey()).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function railwayStateValid(state: string | null, userId: string) {
  if (!state) return false
  const parts = state.split('.')
  if (parts.length !== 4) return false
  const [uid, nonce, exp, sig] = parts
  if (uid !== userId || !nonce || !exp || !sig) return false
  if (Number(exp) < Date.now()) return false
  const expected = createHmac('sha256', signingKey()).update(`${uid}.${nonce}.${exp}`).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function newPkce() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export function railwayOauthCookies(state: string, verifier: string) {
  return [cookie(STATE_COOKIE, state, 600), cookie(VERIFIER_COOKIE, verifier, 600)]
}

export function clearRailwayOauthCookies() {
  return [cookie(STATE_COOKIE, '', 0), cookie(VERIFIER_COOKIE, '', 0)]
}

export function readCookie(header: string | null, name: string) {
  if (!header) return null
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

export function readRailwayCookies(header: string | null) {
  return {
    state: readCookie(header, STATE_COOKIE),
    verifier: readCookie(header, VERIFIER_COOKIE),
  }
}

export function railwayAuthorizeUrl(req: Request, state: string, challenge: string) {
  const { clientId } = requireRailwayOAuth()
  const url = new URL(AUTH_URL)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', railwayRedirectUri(req))
  url.searchParams.set('scope', SCOPES)
  url.searchParams.set('state', state)
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

async function tokenRequest(body: URLSearchParams): Promise<RailwaySecrets> {
  const { clientId, clientSecret } = requireRailwayOAuth()
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as TokenResponse
  if (!res.ok || !data.access_token) {
    throw Object.assign(new Error(data.error_description || data.error || `Railway token exchange failed (${res.status})`), {
      status: 400,
    })
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  }
}

export function exchangeRailwayCode(code: string, redirectUri: string, verifier: string) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  })
  return tokenRequest(body)
}

async function refreshRailway(refreshToken: string) {
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken })
  return tokenRequest(body)
}

export async function railwayProfile(accessToken: string) {
  const res = await fetch(ME_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as { sub?: string; email?: string; name?: string; picture?: string }
  if (!res.ok || !data.sub) {
    throw Object.assign(new Error('Railway did not return a user profile'), { status: 400 })
  }
  return data
}

async function gql<T>(token: string, query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(GQL_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  })
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message?: string }[] }
  if (!res.ok || json.errors?.length) {
    throw new Error(json.errors?.[0]?.message || `Railway API ${res.status}`)
  }
  return json.data as T
}

function asList<T>(value: T[] | { edges?: { node: T }[] } | null | undefined): T[] {
  if (!value) return []
  if (Array.isArray(value)) return value
  return (value.edges ?? []).map((edge) => edge.node).filter(Boolean)
}

const PROJECTS_QUERY = `query {
  externalWorkspaces {
    id
    name
    projects {
      id
      name
      environments { edges { node { id name } } }
      services {
        edges {
          node {
            id
            name
            serviceInstances {
              edges {
                node {
                  environmentId
                  latestDeployment { id status createdAt staticUrl }
                }
              }
            }
          }
        }
      }
    }
  }
}`

const PROJECTS_FALLBACK = `query {
  externalWorkspaces {
    id
    name
    projects { id name }
  }
}`

type RawWorkspace = {
  id: string
  name: string
  projects?: { id: string; name: string; environments?: unknown; services?: unknown }[] | { edges?: { node: RawProject }[] }
}

type RawProject = {
  id: string
  name: string
  environments?: { id: string; name: string }[] | { edges?: { node: { id: string; name: string } }[] }
  services?: RawService[] | { edges?: { node: RawService }[] }
}

type RawService = {
  id: string
  name: string
  serviceInstances?: {
    edges?: {
      node: {
        environmentId?: string
        latestDeployment?: { id?: string; status?: string; createdAt?: string; staticUrl?: string | null } | null
      }
    }[]
  }
}

function mapProjects(workspaces: RawWorkspace[]): RailwayProject[] {
  const projects: RailwayProject[] = []
  for (const workspace of workspaces) {
    for (const project of asList(workspace.projects as RawProject[])) {
      const environments = asList(project.environments as { id: string; name: string }[])
      const envName = new Map(environments.map((env) => [env.id, env.name]))
      const services = asList(project.services).map((service) => {
        const instance = service.serviceInstances?.edges?.[0]?.node
        const deployment = instance?.latestDeployment
        return {
          id: service.id,
          name: service.name,
          environment: instance?.environmentId ? envName.get(instance.environmentId) ?? null : null,
          deploymentId: deployment?.id ?? null,
          deploymentStatus: deployment?.status ?? null,
          deploymentAt: deployment?.createdAt ?? null,
          url: deployment?.staticUrl ?? null,
        }
      })
      projects.push({
        id: project.id,
        name: project.name,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        services,
      })
    }
  }
  return projects
}

export async function listRailwayProjects(accessToken: string): Promise<RailwayProject[]> {
  try {
    const data = await gql<{ externalWorkspaces: RawWorkspace[] }>(accessToken, PROJECTS_QUERY)
    return mapProjects(data.externalWorkspaces ?? [])
  } catch {
    const data = await gql<{ externalWorkspaces: RawWorkspace[] }>(accessToken, PROJECTS_FALLBACK)
    return mapProjects(data.externalWorkspaces ?? [])
  }
}

/** Returns a usable access token, refreshing and saving it when the stored one is near expiry. */
export async function railwayAccessToken(organizationId: string) {
  const row = await prisma.daveIntegration.findUnique({
    where: { organizationId_provider: { organizationId, provider: 'railway' } },
  })
  if (!row?.secretEnc) throw Object.assign(new Error('Railway is not connected'), { status: 404 })
  const secrets = decryptJson<RailwaySecrets>(row.secretEnc)
  if (secrets.expiresAt - Date.now() > 60_000) return secrets.accessToken
  if (!secrets.refreshToken) {
    throw Object.assign(new Error('Railway session expired. Connect again.'), { status: 401 })
  }
  const next = await refreshRailway(secrets.refreshToken)
  const merged: RailwaySecrets = {
    accessToken: next.accessToken,
    refreshToken: next.refreshToken || secrets.refreshToken,
    expiresAt: next.expiresAt,
  }
  await prisma.daveIntegration.update({
    where: { id: row.id },
    data: { secretEnc: encryptJson(merged), status: 'connected', lastError: null },
  })
  return merged.accessToken
}

export async function loadRailwayProjects(organizationId: string) {
  const token = await railwayAccessToken(organizationId)
  return listRailwayProjects(token)
}

const LOGS_QUERY = `query logs($deploymentId: String!, $limit: Int) {
  deploymentLogs(deploymentId: $deploymentId, limit: $limit) {
    timestamp
    message
    severity
  }
}`

export async function readDeploymentLogs(organizationId: string, deploymentId: string, limit = 80) {
  if (!/^[a-zA-Z0-9-]{8,}$/.test(deploymentId)) {
    throw Object.assign(new Error('Invalid deployment id'), { status: 400 })
  }
  const token = await railwayAccessToken(organizationId)
  const data = await gql<{ deploymentLogs?: { timestamp?: string; message?: string; severity?: string }[] }>(
    token,
    LOGS_QUERY,
    { deploymentId, limit },
  )
  return (data.deploymentLogs ?? [])
    .map((line) => ({
      timestamp: line.timestamp ?? null,
      message: String(line.message ?? '').slice(0, 2000),
      severity: line.severity ?? null,
    }))
    .filter((line) => line.message.trim().length > 0)
}
