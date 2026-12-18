export interface WindowsReleaseInfo {
  version: string
  tagName: string
  publishedAt: string | null
  downloadUrl: string
  fileName: string
  sizeBytes: number | null
  releaseUrl: string
  repo: string
}

const DEFAULT_REPO = 'merdevai477-commits/agentcation'

export function getDesktopReleaseRepo(): string {
  const configured = process.env.DESKTOP_RELEASE_REPO?.trim()
  if (configured && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(configured)) {
    return configured
  }
  return DEFAULT_REPO
}

interface GitHubAsset {
  name?: string
  browser_download_url?: string
  size?: number
}

interface GitHubRelease {
  tag_name?: string
  published_at?: string
  html_url?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GitHubAsset[]
}

/**
 * Resolves the latest published Windows NSIS installer from GitHub Releases.
 * Cached for 5 minutes so /download and /api/download/windows stay fast and never hit GitHub rate limits.
 */
export async function getLatestWindowsRelease(): Promise<WindowsReleaseInfo | null> {
  const repo = getDesktopReleaseRepo()
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Agentication-Web',
  }
  const token = process.env.GITHUB_RELEASES_TOKEN?.trim()
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      next: { revalidate: 300 },
    })
    if (!res.ok) return null
    const data = (await res.json()) as GitHubRelease
    const assets = Array.isArray(data.assets) ? data.assets : []
    const exe =
      assets.find((a) => typeof a.name === 'string' && /^Agentication-Setup-.*\.exe$/i.test(a.name)) ??
      assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'))
    if (!exe?.browser_download_url || !exe.name) return null

    const tagName = data.tag_name || 'v0.1.0'
    const version = tagName.replace(/^desktop-v/i, '').replace(/^v/i, '')
    return {
      version,
      tagName,
      publishedAt: data.published_at ?? null,
      downloadUrl: exe.browser_download_url,
      fileName: exe.name,
      sizeBytes: typeof exe.size === 'number' ? exe.size : null,
      releaseUrl: data.html_url || `https://github.com/${repo}/releases/latest`,
      repo,
    }
  } catch {
    return null
  }
}
