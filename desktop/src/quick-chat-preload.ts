import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('quickChat', {
  submit: (text: string) => ipcRenderer.send('quick-chat:submit', text),
  close: () => ipcRenderer.send('quick-chat:close'),
  openApp: () => ipcRenderer.send('quick-chat:open-app'),
  openSettings: () => ipcRenderer.send('quick-chat:open-settings'),
  onFocusInput: (cb: () => void) => {
    const listener = () => cb()
    ipcRenderer.on('quick-chat:focus', listener)
    return () => ipcRenderer.removeListener('quick-chat:focus', listener)
  },
})
