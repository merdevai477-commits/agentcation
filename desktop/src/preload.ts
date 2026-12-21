import { contextBridge, ipcRenderer } from 'electron'

// Narrow, typed surface. Never expose ipcRenderer itself.
contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true as const,
  getInfo: () => ipcRenderer.invoke('desktop:get-info'),
  startBrowserSignIn: (next?: string) => ipcRenderer.invoke('desktop:start-browser-auth', { next }),
  openExternal: (url: string) => ipcRenderer.invoke('desktop:open-external', { url }),
  notify: (payload: { title: string; body: string; route?: string }) =>
    ipcRenderer.invoke('desktop:notify', payload),
  getAutoLaunch: () => ipcRenderer.invoke('desktop:get-auto-launch'),
  setAutoLaunch: (enabled: boolean) => ipcRenderer.invoke('desktop:set-auto-launch', { enabled }),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  devuse: {
    apiVersion: 1 as const,
    isAvailable: true as const,
    submit: (payload: { id: string; sessionId: string; text: string }) =>
      ipcRenderer.invoke('devuse:submit', { ...payload, apiVersion: 1 }),
    onEvent: (cb: (event: unknown) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, data: unknown) => cb(data)
      ipcRenderer.on('devuse:event', listener)
      return () => ipcRenderer.removeListener('devuse:event', listener)
    },
    answer: (id: string, value: string) =>
      ipcRenderer.invoke('devuse:answer', { id, value }),
    confirm: (id: string, approved: boolean) =>
      ipcRenderer.invoke('devuse:confirm', { id, approved }),
    stop: (id?: string) => ipcRenderer.invoke('devuse:stop', id ? { id } : undefined),
    openSettings: () => ipcRenderer.invoke('devuse:open-settings'),
  },
})
