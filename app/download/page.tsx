import type { Metadata } from 'next'
import { DownloadPage } from '@/components/download-page'
import { getDesktopReleaseRepo, getLatestWindowsRelease } from '@/lib/server/desktop-release'

export const metadata: Metadata = {
  title: 'Download Agentication Desktop — Windows (.exe)',
  description:
    'Download the official Agentication Desktop app for Windows. Instant browser sign-in, System Tray mode, native notifications, and automatic updates.',
  alternates: { canonical: '/download' },
}

export const revalidate = 300

export default async function Page() {
  const release = await getLatestWindowsRelease()
  const repo = getDesktopReleaseRepo()
  return <DownloadPage release={release} releasesUrl={`https://github.com/${repo}/releases`} />
}
