// Derives the exact Clerk Frontend API host and Accounts host used by the navigation allow-list.
// Sources (first match wins): explicit env vars, then the publishable key from env / ../.env.local / ../.env.
import fs from 'node:fs'
import path from 'node:path'

const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

function readEnvFile(file, name) {
  try {
    const m = new RegExp(`^${name}=(.+)$`, 'm').exec(fs.readFileSync(file, 'utf8'))
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : undefined
  } catch {
    return undefined
  }
}

export function frontendHostFromPublishableKey(key) {
  const m = /^pk_(?:test|live)_(.+)$/.exec(key ?? '')
  if (!m) return undefined
  const decoded = Buffer.from(m[1], 'base64').toString('utf8')
  return decoded.endsWith('$') ? decoded.slice(0, -1) : undefined
}

/** `clerk.example.com` → `accounts.example.com`; `slug.clerk.accounts.dev` → `slug.accounts.dev`. */
export function accountsHostFromFrontendHost(host) {
  if (host.endsWith('.clerk.accounts.dev')) return host.replace(/\.clerk\.accounts\.dev$/, '.accounts.dev')
  if (host.startsWith('clerk.')) return `accounts.${host.slice('clerk.'.length)}`
  return undefined
}

export function resolveClerkHosts(rootDir, env = process.env) {
  const pk =
    env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    readEnvFile(path.join(rootDir, '.env.local'), 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY') ||
    readEnvFile(path.join(rootDir, '.env'), 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY')
  const frontend = (env.DESKTOP_CLERK_FRONTEND_HOST || frontendHostFromPublishableKey(pk) || '').toLowerCase()
  const accounts = (
    env.DESKTOP_CLERK_ACCOUNTS_HOST || (frontend ? accountsHostFromFrontendHost(frontend) : '') || ''
  ).toLowerCase()
  const hosts = [frontend, accounts].filter(Boolean)
  for (const h of hosts) if (!HOST_RE.test(h)) throw new Error(`invalid Clerk host: ${h}`)
  return { frontend: frontend || null, accounts: accounts || null, hosts: [...new Set(hosts)] }
}
