const SECRET_KEY_PATTERN = /api.?key|token|secret/i;

/**
 * Shallow-clone an object and mask any secret-bearing keys (such as vlmApiKey)
 * before writing it to logs.
 */
export function redactSettings<T extends Record<string, unknown>>(
  obj: T | null | undefined,
): Record<string, unknown> {
  if (!obj || typeof obj !== 'object') {
    return {};
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SECRET_KEY_PATTERN.test(key) && value) {
      sanitized[key] = '***REDACTED***';
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
