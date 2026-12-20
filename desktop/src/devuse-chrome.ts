import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface ChromeProfileInfo {
  directory: string
  name: string
  email?: string
  label: string
}

export function getDefaultChromeLocalStatePath(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Local State')
}

export function listChromeProfiles(
  localStatePath: string = getDefaultChromeLocalStatePath(),
): ChromeProfileInfo[] {
  try {
    if (!fs.existsSync(localStatePath)) return []
    const raw = JSON.parse(fs.readFileSync(localStatePath, 'utf8')) as {
      profile?: {
        info_cache?: Record<
          string,
          { name?: string; user_name?: string; gaia_name?: string }
        >
      }
    }
    const cache = raw.profile?.info_cache
    if (!cache || typeof cache !== 'object') return []

    const profiles: ChromeProfileInfo[] = []
    for (const [directory, info] of Object.entries(cache)) {
      if (!directory || typeof info !== 'object' || info === null) continue
      const name = (info.gaia_name || info.name || directory).trim()
      const email = typeof info.user_name === 'string' && info.user_name.trim() ? info.user_name.trim() : undefined
      const label = email ? `${name} (${email})` : name
      profiles.push({ directory, name, email, label })
    }
    return profiles
  } catch {
    return []
  }
}

export function findChromeExecutable(): string | null {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

export function buildChromeLaunchArgs(profileDir?: string, url?: string): string[] {
  const args: string[] = []
  if (profileDir && /^[A-Za-z0-9 _.-]+$/.test(profileDir)) {
    args.push(`--profile-directory=${profileDir}`)
  }
  if (url) {
    if (!/^https:\/\/[^\s"<>|]+$/i.test(url)) {
      throw new Error('Only https:// URLs are allowed')
    }
    args.push(url)
  }
  return args
}

export function launchChromeWithProfile(
  profileDir?: string,
  url?: string,
): { ok: boolean; reason?: string } {
  const exe = findChromeExecutable()
  if (!exe) {
    return { ok: false, reason: 'Google Chrome is not installed.' }
  }
  try {
    const args = buildChromeLaunchArgs(profileDir, url)
    const child = spawn(exe, args, {
      detached: true,
      shell: false,
      stdio: 'ignore',
    })
    child.unref()
    return { ok: true }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) }
  }
}
