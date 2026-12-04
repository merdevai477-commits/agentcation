import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

function key(): Buffer {
  const raw = process.env.META_TOKEN_KEY?.trim() || process.env.DAVE_ENCRYPTION_KEY?.trim()
  if (!raw || raw.length < 32) {
    throw Object.assign(
      new Error('META_TOKEN_KEY is not configured (32+ characters, or set DAVE_ENCRYPTION_KEY)'),
      { status: 503 },
    )
  }
  return createHash('sha256').update(raw).digest()
}

/** AES-256-GCM. Output is `iv.tag.ciphertext` in base64url. */
export function encryptMeta(value: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}

export function decryptMeta(payload: string): string {
  const [iv, tag, body] = payload.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
}
