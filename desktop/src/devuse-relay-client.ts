import { session } from 'electron'
import os from 'node:os'
import type { EngineEvent } from '@devuse/engine'

export type RelayAction =
  | { action: 'submit'; id: string; sessionId: string; text: string }
  | { action: 'stop'; id?: string }
  | { action: 'answer'; id: string; value: string }
  | { action: 'confirm'; id: string; approved: boolean }

export class DevuseRelayClient {
  private readonly endpointUrl: string
  private readonly deviceId: string
  private readonly deviceName: string
  private timer: ReturnType<typeof setInterval> | null = null
  private busy = false
  private disposed = false

  constructor(
    serverUrl: string,
    private readonly isEnabled: () => boolean,
    private readonly onAction: (action: RelayAction) => void,
  ) {
    this.endpointUrl = new URL('/api/devuse/relay/desktop', serverUrl).toString()
    this.deviceName = os.hostname() || 'Windows PC'
    this.deviceId = `win-${this.deviceName}`.slice(0, 64)
  }

  start(): void {
    if (this.timer || this.disposed) return
    void this.pollOnce()
    this.timer = setInterval(() => {
      void this.pollOnce()
    }, 2500)
  }

  private async pollOnce(): Promise<void> {
    if (this.disposed || this.busy || !this.isEnabled()) return
    this.busy = true
    try {
      const res = await session.defaultSession.fetch(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'poll',
          deviceId: this.deviceId,
          deviceName: this.deviceName,
        }),
        credentials: 'include',
        signal: AbortSignal.timeout(8000),
      })
      if (!res.ok) return
      const data = (await res.json()) as { ok?: boolean; actions?: RelayAction[] }
      if (data.ok && Array.isArray(data.actions)) {
        for (const action of data.actions) {
          this.onAction(action)
        }
      }
    } catch {
      /* offline or unauthenticated; retry next tick */
    } finally {
      this.busy = false
    }
  }

  async forwardEvent(ev: EngineEvent): Promise<void> {
    if (this.disposed || !this.isEnabled()) return
    try {
      await session.defaultSession.fetch(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'event',
          deviceId: this.deviceId,
          event: ev,
        }),
        credentials: 'include',
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      /* ignore transient relay push error */
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
