import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('devuseModal', {
  onInit: (cb: (payload: unknown) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data)
    ipcRenderer.on('devuse-modal:init', listener)
    return () => ipcRenderer.removeListener('devuse-modal:init', listener)
  },
  resolve: (result: unknown) => ipcRenderer.send('devuse-modal:resolve', result),
  pickFolder: () => ipcRenderer.invoke('devuse-modal:pick-folder') as Promise<string | null>,
})
