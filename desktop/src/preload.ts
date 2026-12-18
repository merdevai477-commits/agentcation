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
})
