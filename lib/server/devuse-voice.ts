import { SlidingWindowLimiter } from './rate-limit'

export const DEVUSE_VOICE_DEFAULT_MODEL = 'gemini-2.5-flash'
export const DEVUSE_VOICE_MAX_BASE64_CHARS = 7_000_000 // ~5 MB audio
export const DEVUSE_VOICE_TIMEOUT_MS = 20_000

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
])

const voiceRateLimiter = new SlidingWindowLimiter(20, 60_000)

export interface VoiceLogger {
  info: (meta: Record<string, unknown>) => void
  warn: (meta: Record<string, unknown>) => void
}

const defaultLogger: VoiceLogger = {
  info: (meta) => {
    console.info('[devuse-voice]', JSON.stringify(meta))
  },
  warn: (meta) => {
    console.warn('[devuse-voice]', JSON.stringify(meta))
  },
}

export interface HandleVoiceOptions {
  userId: string | null | undefined
  rawBody: unknown
  env?: Record<string, string | undefined>
  fetchImpl?: typeof fetch
  logger?: VoiceLogger
}

export interface HandleVoiceResult {
  status: number
  body:
    | { ok: true; text: string; model: string; latencyMs: number }
    | { ok: false; error: string }
}

export function normalizeAudioMime(raw: string): string | null {
  const base = raw.split(';')[0]?.trim().toLowerCase() ?? ''
  if (!ALLOWED_AUDIO_MIMES.has(base)) return null
  if (base === 'audio/x-m4a') return 'audio/mp4'
  if (base === 'audio/mp3') return 'audio/mpeg'
  return base
}

export async function handleDevuseVoice(
  opts: HandleVoiceOptions,
): Promise<HandleVoiceResult> {
  const env = opts.env ?? process.env
  const logger = opts.logger ?? defaultLogger
  const fetchImpl = opts.fetchImpl ?? fetch
  const startedAt = Date.now()

  if (!opts.userId) {
    return { status: 401, body: { ok: false, error: 'unauthenticated' } }
  }

  if ((env.DEVUSE_ENABLED ?? 'true').trim().toLowerCase() === 'false') {
    return { status: 503, body: { ok: false, error: 'disabled' } }
  }

  const rl = voiceRateLimiter.check(opts.userId)
  if (!rl.allowed) {
    return { status: 429, body: { ok: false, error: 'rate_limited' } }
  }

  const apiKey = (env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO_API_KEY || '').trim()
  if (!apiKey) {
    logger.warn({ event: 'voice_unconfigured', userId: opts.userId })
    return { status: 503, body: { ok: false, error: 'voice_unconfigured' } }
  }

  if (!opts.rawBody || typeof opts.rawBody !== 'object') {
    return { status: 400, body: { ok: false, error: 'bad_request' } }
  }

  const raw = opts.rawBody as Record<string, unknown>
  const audioBase64 = typeof raw.audioBase64 === 'string' ? raw.audioBase64.trim() : ''
  const rawMime = typeof raw.mimeType === 'string' ? raw.mimeType : ''
  const locale = typeof raw.locale === 'string' && raw.locale.length <= 16 ? raw.locale : 'ar-EG'

  const mimeType = normalizeAudioMime(rawMime)
  if (!mimeType || !audioBase64 || audioBase64.length > DEVUSE_VOICE_MAX_BASE64_CHARS) {
    return { status: 400, body: { ok: false, error: 'invalid_audio' } }
  }

  // Validate base64 characters only (prevent injection / malformed data)
  if (!/^[A-Za-z0-9+/=\s]+$/.test(audioBase64)) {
    return { status: 400, body: { ok: false, error: 'invalid_audio' } }
  }

  const model = (env.DEVUSE_VOICE_MODEL || DEVUSE_VOICE_DEFAULT_MODEL).trim()
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`

  const prompt =
    locale.startsWith('ar')
      ? 'فرّغ هذا الصوت بدقة إلى نص أمر كمبيوتر باللهجة المصرية أو العربية أو الإنجليزية كما نُطق بالضبط (مثل أسماء البرامج: كرسر، فيجما، كروم، فيجوال ستوديو، ترمينال، إيميوليتور). أعد النص المنطوق فقط بدون علامات تنصيص أو شرح أو تشكيل زائد. إذا كان الصوت فارغاً أعد نصاً فارغاً.'
      : 'Transcribe this voice command accurately into plain text exactly as spoken (preserve app/tech names like Cursor, Figma, Chrome, VS Code, Terminal, Emulator, Arabic/Egyptian or English). Return ONLY the spoken text without quotes or commentary. If silent, return empty string.'

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DEVUSE_VOICE_TIMEOUT_MS)

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: audioBase64.replace(/\s+/g, ''),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 256,
        },
      }),
      signal: controller.signal,
    })

    const latencyMs = Date.now() - startedAt
    const approxBytes = Math.floor((audioBase64.length * 3) / 4)

    if (!res.ok) {
      logger.warn({
        event: 'voice_provider_error',
        userId: opts.userId,
        model,
        status: res.status,
        latencyMs,
        audioBytes: approxBytes,
      })
      return { status: 502, body: { ok: false, error: 'provider_error' } }
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>
        }
      }>
    }

    const text = (
      payload.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join(' ') ?? ''
    )
      .replace(/^["'«»]+|["'«»]+$/g, '')
      .trim()

    logger.info({
      event: 'voice_transcribed',
      userId: opts.userId,
      model,
      latencyMs,
      audioBytes: approxBytes,
      hasText: text.length > 0,
    })

    return {
      status: 200,
      body: { ok: true, text, model, latencyMs },
    }
  } catch {
    const latencyMs = Date.now() - startedAt
    logger.warn({
      event: 'voice_fetch_failed',
      userId: opts.userId,
      model,
      latencyMs,
    })
    return { status: 502, body: { ok: false, error: 'provider_error' } }
  } finally {
    clearTimeout(timer)
  }
}

export async function verifyDevuseVoiceStatus(opts: {
  userId: string | null | undefined
  env?: Record<string, string | undefined>
  fetchImpl?: typeof fetch
}): Promise<{
  status: number
  body: {
    ok: boolean
    configured: boolean
    keyValid?: boolean
    model: string
    error?: string
  }
}> {
  if (!opts.userId) {
    return {
      status: 401,
      body: { ok: false, configured: false, model: DEVUSE_VOICE_DEFAULT_MODEL, error: 'unauthenticated' },
    }
  }
  const env = opts.env ?? process.env
  const fetchImpl = opts.fetchImpl ?? fetch
  const model = (env.DEVUSE_VOICE_MODEL || DEVUSE_VOICE_DEFAULT_MODEL).trim()
  const apiKey = (env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO_API_KEY || '').trim()
  if (!apiKey) {
    return {
      status: 200,
      body: { ok: false, configured: false, keyValid: false, model, error: 'voice_unconfigured' },
    }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8_000)
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: controller.signal,
      },
    )
    return {
      status: 200,
      body: {
        ok: res.ok,
        configured: true,
        keyValid: res.ok,
        model,
        ...(res.ok ? {} : { error: `gemini_http_${res.status}` }),
      },
    }
  } catch {
    return {
      status: 200,
      body: { ok: false, configured: true, keyValid: false, model, error: 'network_error' },
    }
  } finally {
    clearTimeout(timer)
  }
}
