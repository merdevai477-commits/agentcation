import { z } from 'zod'
import { originOf } from './config'

export const DEVUSE_API_VERSION = 1
export const DEVUSE_MAX_TEXT_LENGTH = 2000
export const DEVUSE_MIN_ARMING_MS = 3000
export const DEVUSE_MAX_ARMING_MS = 10_000

const PACKAGED_TRUSTED_ORIGIN = 'https://agintication.com'
const DEV_TRUSTED_ORIGINS = new Set<string>([
  'https://agintication.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
])

export const DevuseSubmitSchema = z.object({
  id: z.string().min(1).max(128),
  sessionId: z.string().min(1).max(128),
  text: z.string().trim().min(1).max(DEVUSE_MAX_TEXT_LENGTH),
  apiVersion: z.number().int().optional(),
})

export const DevuseAnswerSchema = z.object({
  id: z.string().min(1).max(128),
  value: z.string().trim().min(1).max(500),
})

export const DevuseConfirmSchema = z.object({
  id: z.string().min(1).max(128),
  approved: z.boolean(),
})

export const DevuseStopSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
  })
  .optional()

export type DevuseSubmitPayload = z.infer<typeof DevuseSubmitSchema>
export type DevuseAnswerPayload = z.infer<typeof DevuseAnswerSchema>
export type DevuseConfirmPayload = z.infer<typeof DevuseConfirmSchema>

export interface SenderCheckInput {
  senderId: number
  senderFrameUrl: string | undefined | null
  isMainFrame: boolean
  mainWindowWebContentsId: number | null
  isPackaged: boolean
}

export function isTrustedDevuseOrigin(
  url: string | undefined | null,
  isPackaged: boolean,
  devStagingOrigin?: string,
): boolean {
  const origin = originOf(url)
  if (!origin) return false
  if (isPackaged) {
    return origin === PACKAGED_TRUSTED_ORIGIN
  }
  if (devStagingOrigin) {
    const staging = originOf(devStagingOrigin)
    if (staging && origin === staging) return true
  }
  return DEV_TRUSTED_ORIGINS.has(origin)
}

export function assertTrustedDevuseSender(input: SenderCheckInput): void {
  if (input.mainWindowWebContentsId === null) {
    throw new Error('Main window unavailable')
  }
  if (input.senderId !== input.mainWindowWebContentsId) {
    throw new Error('Untrusted webContents')
  }
  if (!input.isMainFrame) {
    throw new Error('Subframe IPC rejected')
  }
  if (!isTrustedDevuseOrigin(input.senderFrameUrl, input.isPackaged, process.env.DEVUSE_STAGING_ORIGIN)) {
    throw new Error('Untrusted origin')
  }
}

export function assertSupportedApiVersion(version: number | undefined): void {
  if (version !== undefined && version !== DEVUSE_API_VERSION) {
    throw new Error(`Unsupported Devuse API version: ${String(version)}`)
  }
}

export function clampDesktopArmingMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEVUSE_MIN_ARMING_MS
  return Math.max(DEVUSE_MIN_ARMING_MS, Math.min(DEVUSE_MAX_ARMING_MS, Math.round(ms)))
}

export class DevuseRateLimiter {
  private readonly timestamps: number[] = []

  constructor(
    private readonly maxRequests = 12,
    private readonly windowMs = 60_000,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  tryConsume(): boolean {
    const now = this.nowFn()
    while (this.timestamps.length > 0 && now - this.timestamps[0]! >= this.windowMs) {
      this.timestamps.shift()
    }
    if (this.timestamps.length >= this.maxRequests) {
      return false
    }
    this.timestamps.push(now)
    return true
  }
}
