import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, safeStorage, session, type IpcMainInvokeEvent } from 'electron'
import os from 'node:os'
import path from 'node:path'
import {
  createDevuseEngine,
  type DevuseEngine,
  type EngineEvent,
} from '@devuse/engine'
import { resolveServerUrl } from './config'
import { launchChromeWithProfile, listChromeProfiles } from './devuse-chrome'
import { GatewayBrainAdapter } from './devuse-gateway'
import { DevuseIsland } from './devuse-island'
import {
  assertSupportedApiVersion,
  assertTrustedDevuseSender,
  DevuseAnswerSchema,
  DevuseConfirmSchema,
  DevuseRateLimiter,
  DevuseStopSchema,
  DevuseSubmitSchema,
} from './devuse-security'
import {
  migrateLegacyDevuseData,
  NativeDevuseSettingsStore,
  SafeStorageSecretStore,
} from './devuse-settings'
import { logger } from './logger'

const COMMAND_WATCHDOG_MS = 120_000

export class DevuseHostService {
  private readonly dataDir: string
  private readonly settingsStore: NativeDevuseSettingsStore
  private readonly secretStore: SafeStorageSecretStore
  private readonly island: DevuseIsland
  private readonly engine: DevuseEngine
  private readonly rateLimiter = new DevuseRateLimiter(12, 60_000)
  private activeCommandId: string | null = null
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly getMainWindow: () => BrowserWindow | null) {
    this.dataDir = path.join(app.getPath('userData'), 'devuse')
    migrateLegacyDevuseData(this.dataDir, [
      path.join(app.getPath('appData'), 'UI-TARS'),
      path.join(os.homedir(), '.devuse'),
    ])

    this.settingsStore = new NativeDevuseSettingsStore(this.dataDir)
    this.secretStore = new SafeStorageSecretStore(this.dataDir, safeStorage)

    this.island = new DevuseIsland((action) => {
      if (action.kind === 'cancel' || action.kind === 'stop') {
        this.emergencyStop(action.id)
      } else if (action.kind === 'confirm') {
        this.engine.confirm(action.id, action.approved)
      } else if (action.kind === 'answer') {
        this.engine.answer(action.id, action.value)
      }
    })

    const serverUrl = resolveServerUrl(app.isPackaged)
    const gatewayModel = new GatewayBrainAdapter(serverUrl, async (url, init) => {
      const res = await session.defaultSession.fetch(url, {
        method: init.method,
        headers: init.headers,
        body: init.body,
        credentials: 'include',
        signal: init.signal,
      })
      return {
        ok: res.ok,
        status: res.status,
        json: () => res.json(),
      }
    })

    this.engine = createDevuseEngine({
      paths: {
        getUserDataDir: () => this.dataDir,
      },
      settings: this.settingsStore,
      secrets: this.secretStore,
      visibility: this.island,
      model: gatewayModel,
      clientVersion: app.getVersion(),
      disableDirectProvider: true,
      disableDescribeScreen: false,
      requestVisionConsent: async () => {
        const current = this.settingsStore.getSettings()
        if (current.visionConsentGranted) return true
        const win = this.getMainWindow()
        const res = await dialog.showMessageBox(win ?? undefined!, {
          type: 'question',
          buttons: ['رفض / Cancel', 'موافقة دائمة / Allow Always'],
          defaultId: 1,
          cancelId: 0,
          title: 'إذن وصف الشاشة والمشاكل — Devuse',
          message: 'السماح لـ Devuse بتصوير الشاشة لتحليل المشاكل؟',
          detail:
            'سيتم طلب موافقتك مرة واحدة فقط. لن تظهر نافذة Devuse أو الهالة في اللقطة، وسيتم التحليل عبر سيرفر Agentication فقط.',
        })
        if (res.response === 1) {
          this.settingsStore.updateSettings({ visionConsentGranted: true })
          return true
        }
        return false
      },
      resolveChromeProfile: async () => this.ensurePreferredChromeProfile(),
      openChrome: async () => {
        const profile = await this.ensurePreferredChromeProfile()
        const profiles = listChromeProfiles()
        const matched = profiles.find((p) => p.directory === profile)
        const res = launchChromeWithProfile(profile)
        return { ok: res.ok, profileName: matched?.label, reason: res.reason }
      },
      capture: {
        listSources: async () => {
          const sources = await desktopCapturer.getSources({
            types: ['screen', 'window'],
            thumbnailSize: { width: 1280, height: 720 },
          })
          return sources.map((s) => ({
            id: s.id,
            name: s.name,
            displayId: s.display_id,
            kind: s.id.startsWith('screen:') ? ('screen' as const) : ('window' as const),
          }))
        },
        capturePrimaryScreenDataUrl: async () => {
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1280, height: 720 },
          })
          const primary = sources[0]
          if (!primary) return undefined
          const jpeg = primary.thumbnail.toJPEG(78)
          return `data:image/jpeg;base64,${jpeg.toString('base64')}`
        },
      },
      logger: {
        info: (msg) => logger.info(`[devuse] ${String(msg)}`),
        warn: (msg) => logger.warn(`[devuse] ${String(msg)}`),
        error: (msg) => logger.error(`[devuse] ${String(msg)}`),
      },
      confirm: {
        confirmHighRisk: async (action, risk) => {
          const win = this.getMainWindow()
          const res = await dialog.showMessageBox(win ?? undefined!, {
            type: risk === 'high' ? 'warning' : 'question',
            buttons: ['Cancel', 'Approve'],
            defaultId: 0,
            cancelId: 0,
            title: 'Devuse Confirmation',
            message: 'Allow this action?',
            detail: action,
          })
          return res.response === 1
        },
      },
    })
  }

  private async ensurePreferredChromeProfile(): Promise<string | undefined> {
    const saved = this.settingsStore.getSettings().preferredChromeProfile
    const profiles = listChromeProfiles()
    if (saved && profiles.some((p) => p.directory === saved)) {
      return saved
    }
    if (profiles.length === 0) return undefined
    if (profiles.length === 1) {
      const only = profiles[0]!.directory
      this.settingsStore.updateSettings({ preferredChromeProfile: only })
      return only
    }

    const win = this.getMainWindow()
    const choices = profiles.slice(0, 6)
    const buttons = [...choices.map((p) => p.label), 'إلغاء / Cancel']
    const res = await dialog.showMessageBox(win ?? undefined!, {
      type: 'question',
      buttons,
      defaultId: 0,
      cancelId: buttons.length - 1,
      title: 'اختر حساب Google Chrome — Devuse',
      message: 'اختر حساب جوجل الذي سيفتحه Devuse دائماً في Chrome:',
      detail: 'سيتم حفظ اختيارك مرة واحدة فقط ولن يُطلب منك مرة أخرى.',
    })
    if (res.response >= 0 && res.response < choices.length) {
      const chosen = choices[res.response]!.directory
      this.settingsStore.updateSettings({ preferredChromeProfile: chosen })
      return chosen
    }
    return undefined
  }

  private assertSender(event: IpcMainInvokeEvent): void {
    const mainWin = this.getMainWindow()
    const mainWcId = mainWin && !mainWin.isDestroyed() ? mainWin.webContents.id : null
    assertTrustedDevuseSender({
      senderId: event.sender.id,
      senderFrameUrl: event.senderFrame?.url,
      isMainFrame: event.senderFrame === event.sender.mainFrame,
      mainWindowWebContentsId: mainWcId,
      isPackaged: app.isPackaged,
    })
  }

  private emitToRenderer(ev: EngineEvent): void {
    this.island.handleEngineEvent(ev)
    const win = this.getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('devuse:event', ev)
    }
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer)
      this.watchdogTimer = null
    }
  }

  private armWatchdog(commandId: string): void {
    this.clearWatchdog()
    this.watchdogTimer = setTimeout(() => {
      if (this.activeCommandId !== commandId) return
      logger.warn(`[devuse] watchdog timeout for command ${commandId}`)
      this.engine.stop(commandId)
      this.emitToRenderer({
        type: 'result',
        id: commandId,
        ok: false,
        summary: 'Command timed out and was stopped safely.',
      })
      this.activeCommandId = null
    }, COMMAND_WATCHDOG_MS)
  }

  submitCommandDirect(input: { id: string; sessionId: string; text: string }): { accepted: boolean } {
    if (!this.rateLimiter.tryConsume()) {
      throw new Error('Rate limit exceeded. Please wait a moment.')
    }
    if (this.activeCommandId !== null) {
      const busyEvent: EngineEvent = {
        type: 'result',
        id: input.id,
        ok: false,
        summary: 'A command is already running. Stop it or wait for it to finish.',
      }
      this.emitToRenderer(busyEvent)
      return { accepted: false }
    }

    // Minimize Agentication main window so the desktop is clear and target apps take foreground cleanly.
    const mainWin = this.getMainWindow()
    if (mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized()) {
      mainWin.minimize()
    }

    this.activeCommandId = input.id
    this.armWatchdog(input.id)

    void (async () => {
      try {
        for await (const ev of this.engine.submitCommand({
          id: input.id,
          sessionId: input.sessionId,
          text: input.text,
        })) {
          this.emitToRenderer(ev)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.error(`[devuse] engine execution error: ${msg}`)
        this.emitToRenderer({
          type: 'result',
          id: input.id,
          ok: false,
          summary: `Engine error: ${msg}`,
        })
      } finally {
        this.clearWatchdog()
        if (this.activeCommandId === input.id) {
          this.activeCommandId = null
        }
      }
    })()

    return { accepted: true }
  }

  registerIpc(): void {
    ipcMain.handle('devuse:submit', (event, rawPayload: unknown) => {
      this.assertSender(event)
      const parsed = DevuseSubmitSchema.parse(rawPayload)
      assertSupportedApiVersion(parsed.apiVersion)
      return this.submitCommandDirect({
        id: parsed.id,
        sessionId: parsed.sessionId,
        text: parsed.text,
      })
    })

    ipcMain.handle('devuse:answer', (event, rawPayload: unknown) => {
      this.assertSender(event)
      const parsed = DevuseAnswerSchema.parse(rawPayload)
      this.engine.answer(parsed.id, parsed.value)
      return { ok: true }
    })

    ipcMain.handle('devuse:confirm', (event, rawPayload: unknown) => {
      this.assertSender(event)
      const parsed = DevuseConfirmSchema.parse(rawPayload)
      this.engine.confirm(parsed.id, parsed.approved)
      return { ok: true }
    })

    ipcMain.handle('devuse:stop', (event, rawPayload: unknown) => {
      this.assertSender(event)
      const parsed = DevuseStopSchema.parse(rawPayload)
      this.emergencyStop(parsed?.id)
      return { ok: true }
    })
  }

  emergencyStop(commandId?: string): void {
    this.clearWatchdog()
    const targetId = commandId ?? this.activeCommandId ?? undefined
    this.engine.stop(targetId)
    if (targetId) {
      this.emitToRenderer({
        type: 'result',
        id: targetId,
        ok: false,
        summary: 'Stopped by user.',
      })
    }
    this.activeCommandId = null
  }

  dispose(): void {
    this.emergencyStop()
    this.island.destroy()
  }
}
