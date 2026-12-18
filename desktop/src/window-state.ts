import { app, BrowserWindow, screen } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  isMaximized: boolean
}

const DEFAULTS: WindowState = { width: 1280, height: 820, isMaximized: false }
const file = () => path.join(app.getPath('userData'), 'window-state.json')

export function loadWindowState(): WindowState {
  try {
    const s = JSON.parse(fs.readFileSync(file(), 'utf8')) as WindowState
    if (typeof s.width !== 'number' || typeof s.height !== 'number') return { ...DEFAULTS }
    if (typeof s.x === 'number' && typeof s.y === 'number') {
      const visible = screen.getAllDisplays().some((d) => {
        const b = d.workArea
        return s.x! < b.x + b.width - 40 && s.x! + s.width > b.x + 40 && s.y! >= b.y - 10 && s.y! < b.y + b.height - 40
      })
      if (!visible) return { ...DEFAULTS }
    }
    return {
      x: s.x,
      y: s.y,
      width: Math.max(900, s.width),
      height: Math.max(600, s.height),
      isMaximized: Boolean(s.isMaximized),
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined
  const save = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized()) return
      const maximized = win.isMaximized()
      const b = maximized ? (loadSavedBounds() ?? win.getNormalBounds()) : win.getBounds()
      const state: WindowState = { ...b, isMaximized: maximized }
      try {
        fs.writeFileSync(file(), JSON.stringify(state))
      } catch {
        /* non-fatal */
      }
    }, 400)
  }
  win.on('resize', save)
  win.on('move', save)
  win.on('maximize', save)
  win.on('unmaximize', save)
  win.on('close', save)
}

function loadSavedBounds() {
  try {
    const s = JSON.parse(fs.readFileSync(file(), 'utf8')) as WindowState
    return { x: s.x ?? 0, y: s.y ?? 0, width: s.width, height: s.height }
  } catch {
    return null
  }
}
