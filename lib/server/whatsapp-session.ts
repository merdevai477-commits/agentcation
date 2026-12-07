import fs from 'fs'
import path from 'path'
import { EventEmitter } from 'events'
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  generateMessageIDV2,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type proto,
  type WASocket,
} from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import pino from 'pino'
import { prisma } from './prisma'
import { handleIncomingText, recordOwnerMessage } from './bizniz-reply'

const logger = pino({ level: 'silent' })

/**
 * IDs of messages this server sent (AI or dashboard). Baileys echoes them back as fromMe
 * upserts; anything fromMe that is NOT in here was typed by the owner on their phone.
 */
const appSentIds = new Set<string>()
/** Plaintext we already decoded, so a retry from the phone can be answered instead of dropped. */
const recentMessages = new Map<string, proto.IMessage>()

function rememberMessage(id: string | null | undefined, message: proto.IMessage | null | undefined) {
  if (!id || !message) return
  recentMessages.set(id, message)
  if (recentMessages.size > 300) {
    const oldest = recentMessages.keys().next().value
    if (oldest) recentMessages.delete(oldest)
  }
}

function rememberAppSent(id: string) {
  appSentIds.add(id)
  setTimeout(() => appSentIds.delete(id), 10 * 60 * 1000)
}

async function sendTracked(sock: WASocket, jid: string, text: string) {
  const messageId = generateMessageIDV2(sock.user?.id)
  rememberAppSent(messageId)
  await sock.sendMessage(jid, { text }, { messageId })
  return messageId
}

/** Text we can store for a message; non-text media gets a short placeholder the AI understands. */
function messageText(message: proto.IMessage): string {
  const text =
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    ''
  if (text.trim()) return text.trim()
  if (message.audioMessage) return '[رسالة صوتية — العميل بعت فويس مش مكتوب]'
  if (message.imageMessage) return '[صورة من غير كلام]'
  if (message.videoMessage) return '[فيديو من غير كلام]'
  if (message.documentMessage) return `[ملف: ${message.documentMessage.fileName || 'document'}]`
  if (message.stickerMessage) return '[ستيكر]'
  if (message.locationMessage) return '[موقع على الخريطة]'
  if (message.contactMessage) return `[جهة اتصال: ${message.contactMessage.displayName || ''}]`
  return ''
}

function messageAgeMs(ts: proto.IWebMessageInfo['messageTimestamp']) {
  const seconds = typeof ts === 'number' ? ts : Number(ts?.toString() || 0)
  return seconds ? Date.now() - seconds * 1000 : 0
}

type Runtime = {
  sock: WASocket | null
  starting: boolean
  qrDataUrl: string | null
  events: EventEmitter
  organizationId: string | null
  /** When true, unexpected disconnects auto-reconnect using saved auth files */
  shouldReconnect: boolean
  reconnectTimer: ReturnType<typeof setTimeout> | null
  reconnectAttempt: number
}

/** In-memory runtimes keyed by Clerk userId — one live WhatsApp session per user. */
const runtimes = new Map<string, Runtime>()
let restoreStarted = false
let resolvedSessionsRoot: string | null = null

/**
 * Persist Baileys creds on a durable disk.
 * On Railway: mount a volume at `/data` (or set WHATSAPP_SESSIONS_DIR).
 * Ephemeral `./.wa-sessions` is wiped on every deploy → forces QR again.
 */
function sessionsRoot() {
  if (resolvedSessionsRoot) return resolvedSessionsRoot

  const candidates: string[] = []
  if (process.env.WHATSAPP_SESSIONS_DIR?.trim()) {
    candidates.push(path.resolve(process.env.WHATSAPP_SESSIONS_DIR.trim()))
  }
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim()) {
    candidates.push(path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH.trim(), '.wa-sessions'))
  }
  candidates.push('/data/.wa-sessions', path.resolve('./.wa-sessions'))

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      const probe = path.join(dir, `.write-ok-${process.pid}`)
      fs.writeFileSync(probe, 'ok')
      fs.unlinkSync(probe)
      resolvedSessionsRoot = dir
      console.log('[whatsapp] sessions dir:', dir)
      return dir
    } catch (err) {
      console.warn('[whatsapp] sessions dir not usable:', dir, (err as Error).message)
    }
  }

  resolvedSessionsRoot = path.resolve('./.wa-sessions')
  fs.mkdirSync(resolvedSessionsRoot, { recursive: true })
  console.warn('[whatsapp] falling back to ephemeral sessions dir:', resolvedSessionsRoot)
  return resolvedSessionsRoot
}

function authPathFor(userId: string) {
  return path.join(sessionsRoot(), userId)
}

function hasSavedCreds(userId: string) {
  return fs.existsSync(path.join(authPathFor(userId), 'creds.json'))
}

function isDurableSessionsDir(dir: string) {
  const normalized = path.resolve(dir).replace(/\\/g, '/')
  const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim()
  if (volume) return normalized.startsWith(path.resolve(volume).replace(/\\/g, '/'))
  // Without a Railway volume only a local (non-Railway) disk survives restarts.
  return !process.env.RAILWAY_ENVIRONMENT && Boolean(process.env.WHATSAPP_SESSIONS_DIR?.trim())
}

function getRuntime(userId: string) {
  let rt = runtimes.get(userId)
  if (!rt) {
    rt = {
      sock: null,
      starting: false,
      qrDataUrl: null,
      events: new EventEmitter(),
      organizationId: null,
      shouldReconnect: false,
      reconnectTimer: null,
      reconnectAttempt: 0,
    }
    rt.events.setMaxListeners(50)
    runtimes.set(userId, rt)
  }
  return rt
}

function clearReconnectTimer(rt: Runtime) {
  if (rt.reconnectTimer) {
    clearTimeout(rt.reconnectTimer)
    rt.reconnectTimer = null
  }
}

function emit(userId: string, type: string, payload: Record<string, unknown> = {}) {
  getRuntime(userId).events.emit('event', {
    type,
    ...payload,
    userId,
    at: new Date().toISOString(),
  })
}

async function persist(
  userId: string,
  organizationId: string,
  data: {
    status?: string
    phoneE164?: string | null
    displayName?: string | null
    lastQrAt?: Date | null
    lastError?: string | null
    autoReplyPaused?: boolean
  },
) {
  const authDir = authPathFor(userId)
  return prisma.whatsAppSession.upsert({
    where: { userId },
    create: {
      userId,
      organizationId,
      authDir,
      status: data.status || 'stopped',
      phoneE164: data.phoneE164 ?? null,
      displayName: data.displayName ?? null,
      lastQrAt: data.lastQrAt ?? null,
      lastError: data.lastError ?? null,
      autoReplyPaused: data.autoReplyPaused ?? false,
    },
    update: {
      autoReplyPaused: data.autoReplyPaused,
      organizationId,
      status: data.status,
      phoneE164: data.phoneE164 === undefined ? undefined : data.phoneE164,
      displayName: data.displayName === undefined ? undefined : data.displayName,
      lastQrAt: data.lastQrAt === undefined ? undefined : data.lastQrAt,
      lastError: data.lastError === undefined ? undefined : data.lastError,
      authDir,
    },
  })
}

function jidToPhone(jid?: string | null) {
  if (!jid) return null
  const user = String(jid).split('@')[0] || ''
  const digits = user.replace(/\D/g, '')
  return digits ? `+${digits}` : null
}

function disconnectCode(err: unknown): number | undefined {
  return (err as { output?: { statusCode?: number } } | undefined)?.output?.statusCode
}

const MISSING_CREDS_ERROR = 'مفيش جلسة محفوظة على السيرفر — امسح QR مرة واحدة.'

/**
 * `lastError` is stored, so it outlives the problem it described. Report one only
 * while it still matches reality, otherwise an old failure haunts a healthy session.
 */
function liveError(stored: string | null | undefined, live: boolean, creds: boolean) {
  if (!stored || live) return null
  if (creds && stored === MISSING_CREDS_ERROR) return null
  return stored
}

function scheduleReconnect(userId: string, organizationId: string) {
  const rt = getRuntime(userId)
  if (!rt.shouldReconnect || rt.starting || rt.sock) return
  if (!hasSavedCreds(userId)) {
    rt.shouldReconnect = false
    void persist(userId, organizationId, {
      status: 'logged_out',
      lastError: MISSING_CREDS_ERROR,
    })
    emit(userId, 'status', { status: 'logged_out' })
    return
  }

  clearReconnectTimer(rt)
  const attempt = rt.reconnectAttempt
  const delay = Math.min(45_000, 1500 * Math.pow(2, Math.min(attempt, 5)))
  rt.reconnectAttempt = attempt + 1

  void persist(userId, organizationId, {
    status: 'reconnecting',
    lastError: `Reconnecting (attempt ${rt.reconnectAttempt})…`,
  })
  emit(userId, 'status', {
    status: 'reconnecting',
    attempt: rt.reconnectAttempt,
    delayMs: delay,
  })

  rt.reconnectTimer = setTimeout(() => {
    rt.reconnectTimer = null
    void startSession(userId, organizationId).catch((err) => {
      console.error('[whatsapp] reconnect failed', userId, (err as Error).message)
      scheduleReconnect(userId, organizationId)
    })
  }, delay)
}

export async function getSession(userId: string) {
  // Kick off restore of previously linked sessions after cold start
  void ensureSessionsRestored()

  const row = await prisma.whatsAppSession.findUnique({ where: { userId } })
  const rt = getRuntime(userId)
  const live = Boolean(rt.sock)
  let status = row?.status || 'stopped'
  if (status === 'ready' && !live && rt.shouldReconnect) status = 'reconnecting'
  if (status === 'ready' && !live && !rt.shouldReconnect && hasSavedCreds(userId)) {
    // Creds exist but socket dead — offer auto-resume
    status = 'reconnecting'
  }

  const creds = hasSavedCreds(userId)
  const root = sessionsRoot()
  return {
    userId,
    status,
    phoneE164: row?.phoneE164 || null,
    displayName: row?.displayName || null,
    lastError: liveError(row?.lastError, live, creds),
    lastQrAt: row?.lastQrAt?.toISOString() || null,
    qrDataUrl: rt.qrDataUrl,
    linked: Boolean(row?.phoneE164) || creds,
    autoReplyPaused: row?.autoReplyPaused ?? false,
    live,
    hasCreds: creds,
    canRestart: creds,
    sessionsDurable: isDurableSessionsDir(root),
    sessionsDir: root,
  }
}

export function subscribe(userId: string, listener: (payload: Record<string, unknown>) => void) {
  void ensureSessionsRestored()
  const rt = getRuntime(userId)
  const handler = (payload: Record<string, unknown>) => listener(payload)
  rt.events.on('event', handler)
  return () => rt.events.off('event', handler)
}

export async function startSession(userId: string, organizationId: string) {
  const rt = getRuntime(userId)
  rt.organizationId = organizationId
  rt.shouldReconnect = true
  clearReconnectTimer(rt)

  if (rt.sock || rt.starting) return getSession(userId)

  rt.starting = true
  fs.mkdirSync(authPathFor(userId), { recursive: true })
  const resuming = hasSavedCreds(userId)
  await persist(userId, organizationId, {
    status: resuming ? 'reconnecting' : 'connecting',
    lastError: null,
  })
  emit(userId, 'status', { status: resuming ? 'reconnecting' : 'connecting' })

  try {
    const { state, saveCreds } = await useMultiFileAuthState(authPathFor(userId))
    const { version } = await fetchLatestBaileysVersion()
    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      logger,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async (key) => (key.id ? recentMessages.get(key.id) : undefined),
      // Keep connection healthier on cloud hosts
      keepAliveIntervalMs: 20_000,
      connectTimeoutMs: 60_000,
      retryRequestDelayMs: 500,
    })
    rt.sock = sock

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update
      if (qr) {
        rt.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 })
        await persist(userId, organizationId, { status: 'qr', lastQrAt: new Date(), lastError: null })
        emit(userId, 'qr', { qrDataUrl: rt.qrDataUrl, status: 'qr' })
        emit(userId, 'status', { status: 'qr' })
      }

      // After phone scan (or while socket is negotiating), show real loading — not a frozen QR
      if (connection === 'connecting' && !qr) {
        rt.qrDataUrl = null
        await persist(userId, organizationId, {
          status: 'connecting',
          lastError: null,
        })
        emit(userId, 'status', { status: 'connecting', qrDataUrl: null })
      }

      if (connection === 'open') {
        rt.qrDataUrl = null
        rt.reconnectAttempt = 0
        clearReconnectTimer(rt)
        const phoneE164 = jidToPhone(sock.user?.id)
        const displayName =
          (sock.user as { name?: string; verifiedName?: string } | undefined)?.name ||
          (sock.user as { verifiedName?: string } | undefined)?.verifiedName ||
          null
        await persist(userId, organizationId, {
          status: 'ready',
          phoneE164,
          displayName,
          lastError: null,
        })
        emit(userId, 'ready', { status: 'ready', phoneE164, displayName })
        emit(userId, 'status', { status: 'ready', phoneE164, displayName })
      }

      if (connection === 'close') {
        const code = disconnectCode(lastDisconnect?.error)
        const loggedOut = code === DisconnectReason.loggedOut
        const restarted = code === DisconnectReason.restartRequired
        rt.sock = null
        rt.starting = false
        rt.qrDataUrl = null

        if (loggedOut) {
          rt.shouldReconnect = false
          clearReconnectTimer(rt)
          await persist(userId, organizationId, {
            status: 'logged_out',
            phoneE164: null,
            displayName: null,
            lastError: 'Logged out from phone — scan QR again',
          })
          emit(userId, 'status', { status: 'logged_out' })
          return
        }

        if (!rt.shouldReconnect) {
          await persist(userId, organizationId, {
            status: 'stopped',
            lastError: (lastDisconnect?.error as Error | undefined)?.message || 'Stopped',
          })
          emit(userId, 'status', { status: 'stopped' })
          return
        }

        // Network blip / restartRequired / server recycle → keep auth and reconnect
        const reason =
          (lastDisconnect?.error as Error | undefined)?.message ||
          (restarted ? 'Restart required' : 'Connection closed')
        await persist(userId, organizationId, {
          status: 'reconnecting',
          lastError: reason,
        })
        emit(userId, 'status', { status: 'reconnecting', error: reason })
        scheduleReconnect(userId, organizationId)
      }
    })

    const emitBiz = (eventType: string, payload: Record<string, unknown> = {}) =>
      emit(userId, eventType, payload)

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      for (const msg of messages) {
        if (!msg.message) {
          if (msg.messageStubType && !msg.key.fromMe) {
            console.warn('[whatsapp] undecryptable message', { userId, stub: msg.messageStubType })
          }
          continue
        }
        const remoteJid = msg.key.remoteJid
        if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue
        if (remoteJid.endsWith('@newsletter') || remoteJid.endsWith('@broadcast')) continue

        rememberMessage(msg.key.id, msg.message)
        const text = messageText(msg.message)
        if (!text) continue

        if (msg.key.fromMe) {
          const id = msg.key.id || ''
          if (id && appSentIds.has(id)) continue
          // Skip history replays; only live phone replies count as a takeover.
          if (messageAgeMs(msg.messageTimestamp) > 2 * 60 * 1000) continue
          if (sock.user?.id && remoteJid.split('@')[0] === sock.user.id.split(/[:@]/)[0]) continue
          try {
            await recordOwnerMessage({
              organizationId,
              userId,
              remoteJid,
              text,
              waMessageId: id || null,
              emit: emitBiz,
            })
          } catch (err) {
            console.error('[whatsapp] record owner message', (err as Error).message)
          }
          continue
        }

        if (type !== 'notify') continue

        await handleIncomingText({
          organizationId,
          userId,
          remoteJid,
          contactName: msg.pushName || null,
          text,
          waMessageId: msg.key.id || null,
          emit: emitBiz,
          sendText: async (jid, body) => {
            if (!rt.sock) return
            await sendTracked(rt.sock, jid, body)
          },
          simulateTyping: async (jid, ms) => {
            if (!rt.sock) {
              await new Promise((r) => setTimeout(r, ms))
              return
            }
            try {
              await rt.sock.sendPresenceUpdate('composing', jid)
            } catch {
              /* ignore */
            }
            await new Promise((r) => setTimeout(r, ms))
            try {
              await rt.sock.sendPresenceUpdate('paused', jid)
            } catch {
              /* ignore */
            }
          },
        })
      }
    })

    rt.starting = false
    return getSession(userId)
  } catch (err) {
    rt.starting = false
    rt.sock = null
    await persist(userId, organizationId, {
      status: rt.shouldReconnect ? 'reconnecting' : 'stopped',
      lastError: (err as Error).message,
    })
    emit(userId, 'status', {
      status: rt.shouldReconnect ? 'reconnecting' : 'stopped',
      error: (err as Error).message,
    })
    if (rt.shouldReconnect) scheduleReconnect(userId, organizationId)
    throw err
  }
}

export async function stopSession(userId: string, organizationId: string) {
  const rt = getRuntime(userId)
  rt.shouldReconnect = false
  clearReconnectTimer(rt)
  if (rt.sock) {
    try {
      rt.sock.end(undefined)
    } catch {
      /* ignore */
    }
    rt.sock = null
  }
  rt.starting = false
  rt.qrDataUrl = null
  await persist(userId, organizationId, { status: 'stopped', lastError: null })
  emit(userId, 'status', { status: 'stopped' })
  return getSession(userId)
}

/** Pause/resume AI replies for every chat while keeping WhatsApp linked and logging messages. */
export async function setAutoReplyPaused(userId: string, organizationId: string, paused: boolean) {
  await persist(userId, organizationId, { autoReplyPaused: paused })
  emit(userId, 'automation', { autoReplyPaused: paused })
  return getSession(userId)
}

/** Send an agent reply without counting it as the owner taking over the chat. */
export async function sendAgentText(userId: string, remoteJid: string, text: string) {
  const rt = getRuntime(userId)
  if (!rt.sock) {
    throw Object.assign(new Error('WhatsApp is not connected right now — reconnect from Authenticate.'), {
      status: 409,
    })
  }
  await sendTracked(rt.sock, remoteJid, text)
}

/** Send a manual reply from the dashboard through the owner's linked WhatsApp. */
export async function sendOwnerMessage(
  userId: string,
  organizationId: string,
  remoteJid: string,
  text: string,
) {
  const rt = getRuntime(userId)
  if (!rt.sock) {
    throw Object.assign(new Error('WhatsApp is not connected right now — reconnect from Authenticate.'), {
      status: 409,
    })
  }
  const waMessageId = await sendTracked(rt.sock, remoteJid, text)
  return recordOwnerMessage({
    organizationId,
    userId,
    remoteJid,
    text,
    waMessageId,
    emit: (type, payload) => emit(userId, type, payload),
  })
}

/**
 * Soft restart: keep auth files, drop the live socket, reconnect without QR.
 * Use after deploys / freezes when creds still exist on disk.
 */
export async function restartSession(userId: string, organizationId: string) {
  if (!hasSavedCreds(userId)) {
    throw Object.assign(
      new Error('مفيش جلسة محفوظة — اعمل تشغيل وامسح QR مرة واحدة، وبعدين ثبّت Volume على /data عشان متضيعش بعد الديلوي.'),
      { status: 400 },
    )
  }

  const rt = getRuntime(userId)
  clearReconnectTimer(rt)
  // Prevent close-handler from racing while we intentionally restart
  rt.shouldReconnect = false
  if (rt.sock) {
    try {
      rt.sock.end(undefined)
    } catch {
      /* ignore */
    }
    rt.sock = null
  }
  rt.starting = false
  rt.qrDataUrl = null
  rt.reconnectAttempt = 0
  rt.shouldReconnect = true

  await persist(userId, organizationId, {
    status: 'reconnecting',
    lastError: null,
  })
  emit(userId, 'status', { status: 'reconnecting', reason: 'manual_restart' })

  return startSession(userId, organizationId)
}

export async function clearSession(userId: string, organizationId: string) {
  const rt = getRuntime(userId)
  rt.shouldReconnect = false
  clearReconnectTimer(rt)
  if (rt.sock) {
    try {
      await rt.sock.logout()
    } catch {
      try {
        rt.sock.end(undefined)
      } catch {
        /* ignore */
      }
    }
    rt.sock = null
  }
  rt.starting = false
  rt.qrDataUrl = null
  rt.reconnectAttempt = 0

  const dir = authPathFor(userId)
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })

  await persist(userId, organizationId, {
    status: 'logged_out',
    phoneE164: null,
    displayName: null,
    lastError: null,
  })
  emit(userId, 'status', { status: 'logged_out' })
  return getSession(userId)
}

/** After deploy/restart: resume sessions that still have creds on disk */
export async function ensureSessionsRestored() {
  if (restoreStarted) return
  restoreStarted = true
  try {
    if (!process.env.DATABASE_URL?.trim()) return
    // Touch sessions root early so logs show durable vs ephemeral path
    const root = sessionsRoot()
    console.log(
      '[whatsapp] restore boot — dir=',
      root,
      'durable=',
      isDurableSessionsDir(root),
    )

    const rows = await prisma.whatsAppSession.findMany({
      where: {
        OR: [
          { status: { in: ['ready', 'connecting', 'reconnecting', 'qr', 'stopped'] } },
          { phoneE164: { not: null } },
        ],
      },
      take: 80,
    })
    for (const row of rows) {
      if (!hasSavedCreds(row.userId)) {
        if (row.phoneE164 || row.status === 'ready') {
          console.warn(
            '[whatsapp] DB says linked but creds missing for',
            row.userId,
            '— need QR once, then mount volume at /data',
          )
        }
        continue
      }
      // Don't auto-wake sessions the owner explicitly stopped
      if (row.status === 'stopped' || row.status === 'logged_out') continue

      const rt = getRuntime(row.userId)
      if (rt.sock || rt.starting) continue
      rt.shouldReconnect = true
      rt.organizationId = row.organizationId
      void startSession(row.userId, row.organizationId).catch((err) => {
        console.error('[whatsapp] restore failed', row.userId, (err as Error).message)
      })
    }
  } catch (err) {
    console.error('[whatsapp] ensureSessionsRestored', (err as Error).message)
  }
}
