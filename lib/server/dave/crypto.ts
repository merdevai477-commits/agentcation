import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

function key(): Buffer {
  const raw = process.env.DAVE_ENCRYPTION_KEY?.trim()
  if (!raw || raw.length < 32) {
    throw Object.assign(
      new Error('DAVE_ENCRYPTION_KEY is not configured (needs at least 32 characters)'),
      { status: 503 },
    )
  }
  return createHash('sha256').update(raw).digest()
}

/** AES-256-GCM; output is `iv.tag.ciphertext` in base64url. */
export function encryptJson(value: unknown): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}

export function decryptJson<T>(payload: string | null | undefined): T {
  if (!payload) throw new Error('Integration has no stored credentials')
  const [iv, tag, body] = payload.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key(), iv)
  decipher.setAuthTag(tag)
  const text = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
  return JSON.parse(text) as T
}
