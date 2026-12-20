import { BrowserWindow, dialog, ipcMain, screen } from 'electron'
import path from 'node:path'

let folderHandlerRegistered = false

function ensureFolderHandler(): void {
  if (folderHandlerRegistered) return
  folderHandlerRegistered = true
  ipcMain.handle('devuse-modal:pick-folder', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openDirectory'],
    })
    return res.canceled ? null : (res.filePaths[0] ?? null)
  })
}

export function showDevuseModal<T>(
  payload: Record<string, unknown>,
  size: { width?: number; height?: number } = {},
): Promise<T | null> {
  ensureFolderHandler()
  return new Promise<T | null>((resolve) => {
    const primary = screen.getPrimaryDisplay().workArea
    const width = size.width ?? 540
    const height = size.height ?? 340
    const x = Math.round(primary.x + (primary.width - width) / 2)
    const y = Math.round(primary.y + (primary.height - height) / 2)

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'modal-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
      },
    })

    win.setContentProtection(true)
    win.setAlwaysOnTop(true, 'screen-saver')

    let settled = false
    const finish = (value: T | null) => {
      if (settled) return
      settled = true
      ipcMain.removeListener('devuse-modal:resolve', onResolve)
      if (!win.isDestroyed()) win.close()
      resolve(value)
    }

    const onResolve = (event: Electron.IpcMainEvent, data: unknown) => {
      if (event.sender.id !== win.webContents.id) return
      finish((data ?? null) as T | null)
    }

    ipcMain.on('devuse-modal:resolve', onResolve)
    win.on('closed', () => finish(null))

    void win.loadFile(path.join(__dirname, '..', 'renderer', 'native-modal.html'))
    win.webContents.once('did-finish-load', () => {
      if (win.isDestroyed()) return
      win.webContents.send('devuse-modal:init', payload)
      win.show()
      win.moveTop()
      win.focus()
    })
  })
}
