/** Typed access to the Electron preload bridge. Safe to import on the web (everything no-ops). */
export interface DesktopBridge {
  isDesktop: true
  getInfo(): Promise<{ isDesktop: true; version: string; platform: string; serverUrl: string }>
  startBrowserSignIn(next?: string): Promise<void>
  openExternal(url: string): Promise<void>
  notify(payload: { title: string; body: string; route?: string }): Promise<void>
  getAutoLaunch(): Promise<boolean>
  setAutoLaunch(enabled: boolean): Promise<void>
  checkForUpdates(): Promise<void>
}

declare global {
  interface Window {
    desktop?: DesktopBridge
  }
}

export function getDesktop(): DesktopBridge | undefined {
  return typeof window === 'undefined' ? undefined : window.desktop
}

export function isDesktopApp(): boolean {
  return Boolean(getDesktop())
}

export async function openInDefaultBrowser(url: string): Promise<boolean> {
  const d = getDesktop()
  if (!d) return false
  await d.openExternal(url)
  return true
}

export async function sendDesktopNotification(title: string, body: string, route?: string) {
  await getDesktop()?.notify({ title, body, route })
}
