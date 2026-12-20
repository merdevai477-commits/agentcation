import { contextBridge, ipcRenderer } from 'electron'

export type IslandAction =
  | { kind: 'cancel'; id: string }
  | { kind: 'stop'; id?: string }
  | { kind: 'confirm'; id: string; approved: boolean }
  | { kind: 'answer'; id: string; value: string }

contextBridge.exposeInMainWorld('islandBridge', {
  onState: (cb: (state: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: unknown) => cb(state)
    ipcRenderer.on('island:state', listener)
    return () => ipcRenderer.removeListener('island:state', listener)
  },
  sendAction: (action: IslandAction) => ipcRenderer.send('island:action', action),
})
