type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

type OpenRouterResponse = {
  error?: { message?: string }
  message?: string
  choices?: {
    message?: {
      content?: string | null
      reasoning?: string | null
    }
  }[]
}

const MANDATORY_REASONING_RE = /(?:^|\/)(?:ergo|o1|o3|o4|deepseek-r1|qwq)|reasoning|thinking/i

export async function chatCompletion({
  messages,
  temperature = 0.35,
  maxTokens = 800,
  model: modelOverride,
  title = 'Agentication Dev Business',
  timeoutMs = 20_000,
}: {
  messages: ChatMessage[]
  temperature?: number
  maxTokens?: number
  model?: string
  title?: string
  timeoutMs?: number
}) {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim()
  if (!apiKey) throw new Error('AI engine is not configured on the server')

  const base = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, '')
  const model = modelOverride || process.env.OPENROUTER_MODEL || 'qwen/qwen3.7-flash'

  const send = async (disableReasoning: boolean): Promise<{ ok: boolean; statusText: string; data: OpenRouterResponse }> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature,
      max_tokens: disableReasoning ? maxTokens : Math.max(maxTokens, 2400),
      reasoning: disableReasoning ? { effort: 'none' } : { effort: 'low' },
    }
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://agintication.com',
          'X-Title': title,
        },
        body: JSON.stringify(body),
      })
      const data = (await res.json().catch(() => ({}))) as OpenRouterResponse
      return { ok: res.ok, statusText: res.statusText, data }
    } catch (err) {
      if (controller.signal.aborted) throw new Error('AI engine timed out')
      throw err
    } finally {
      clearTimeout(timer)
    }
  }

  const preferDisable = !MANDATORY_REASONING_RE.test(model)
  let result = await send(preferDisable)

  // Automatic fallback if any other endpoint rejects disabled reasoning
  const errMsg = result.data?.error?.message || result.data?.message || ''
  if (!result.ok && preferDisable && /reasoning.*mandatory|cannot be disabled/i.test(errMsg)) {
    result = await send(false)
  }

  if (!result.ok) {
    const rawMsg = result.data?.error?.message || result.data?.message || result.statusText
    console.error('[ai-engine] upstream error:', rawMsg)
    throw new Error(`AI engine error: ${String(rawMsg).replace(/openrouter/gi, 'AI engine')}`)
  }

  const msg = result.data?.choices?.[0]?.message
  const text = (msg?.content || msg?.reasoning || '').trim()
  if (!text) {
    throw new Error('AI engine returned an empty reply')
  }
  return text
}
