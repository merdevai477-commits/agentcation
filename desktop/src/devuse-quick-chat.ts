import { BrowserWindow, ipcMain, screen } from 'electron'
import path from 'node:path'

export class DevuseQuickChat {
  private win: BrowserWindow | null = null

  constructor(private readonly onSubmitCommand: (text: string) => void) {
    ipcMain.on('quick-chat:submit', (event, raw: unknown) => {
      if (!this.win || this.win.isDestroyed()) return
      if (event.sender.id !== this.win.webContents.id) return
      if (typeof raw !== 'string') return
      const trimmed = raw.trim()
      if (!trimmed || trimmed.length > 1200) return
      this.hide()
      this.onSubmitCommand(trimmed)
    })

    ipcMain.on('quick-chat:close', (event) => {
      if (!this.win || this.win.isDestroyed()) return
      if (event.sender.id !== this.win.webContents.id) return
      this.hide()
    })
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win

    const primary = screen.getPrimaryDisplay().workArea
    const width = 580
    const height = 188
    const x = Math.round(primary.x + (primary.width - width) / 2)
    const y = Math.round(primary.y + Math.max(80, Math.round(primary.height * 0.22)))

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'quick-chat-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
      },
    })

    win.setContentProtection(true)
    win.setAlwaysOnTop(true, 'floating')
    void win.loadFile(path.join(__dirname, '..', 'renderer', 'quick-chat.html'))
    win.on('blur', () => {
      if (!win.isDestroyed() && win.isVisible()) {
        win.hide()
      }
    })
    win.on('closed', () => {
      if (this.win === win) this.win = null
    })

    this.win = win
    return win
  }

  toggle(): void {
    const win = this.ensureWindow()
    if (win.isVisible()) {
      win.hide()
      return
    }
    win.show()
    win.focus()
    win.webContents.send('quick-chat:focus')
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide()
    }
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy()
    }
    this.win = null
  }
}
