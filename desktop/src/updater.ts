import { app, BrowserWindow, dialog } from 'electron'
import { autoUpdater } from 'electron-updater'
import { logger } from './logger'

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
const STARTUP_DELAY_MS = 30 * 1000

let started = false
let manualCheck = false

export function setupUpdater(opts: { getWindow(): BrowserWindow | null; setQuitting(): void }): void {
  if (started) return
  started = true

  if (!app.isPackaged && process.env.DESKTOP_TEST_UPDATER === '1') {
    autoUpdater.forceDevUpdateConfig = true
  }

  autoUpdater.logger = logger
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = false

  autoUpdater.on('checking-for-update', () => logger.info('[updater] checking'))
  autoUpdater.on('update-available', (i) => logger.info('[updater] available', i.version))
  autoUpdater.on('update-not-available', () => {
    logger.info('[updater] up to date')
    if (manualCheck) {
      manualCheck = false
      void dialog.showMessageBox({ type: 'info', message: 'You are up to date.', detail: `Agentication ${app.getVersion()}` })
    }
  })
  autoUpdater.on('error', (e) => {
    logger.error('[updater] error', e?.message ?? e)
    manualCheck = false
  })
  autoUpdater.on('update-downloaded', async (info) => {
    manualCheck = false
    logger.info('[updater] downloaded', info.version)
    const win = opts.getWindow()
    const options = {
      type: 'info' as const,
      buttons: ['Restart Now', 'Later'],
      defaultId: 0,
      cancelId: 1,
      message: `Agentication ${info.version} is ready to install.`,
      detail: 'Restart now to finish updating, or it will be installed the next time you start the app.',
    }
    const { response } = win && !win.isDestroyed() ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options)
    if (response === 0) {
      logger.info('[updater] user accepted restart')
      opts.setQuitting() // close-to-tray must not swallow the quit
      autoUpdater.quitAndInstall()
    }
  })

  setTimeout(() => void check(), STARTUP_DELAY_MS)
  setInterval(() => void check(), CHECK_INTERVAL_MS)
}

async function check() {
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    logger.warn('[updater] check failed', (e as Error).message)
  }
}

export function checkForUpdatesManually(): void {
  if (!app.isPackaged) {
    void dialog.showMessageBox({ type: 'info', message: 'Updates are only available in installed builds.' })
    return
  }
  manualCheck = true
  void check()
}
