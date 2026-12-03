type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export async function chatCompletion({
  messages,
  temperature = 0.35,
  maxTokens = 800,
  model: modelOverride,
  title = 'Agentication Dev Business',
}: {
  messages: ChatMessage[]
  temperature?: number
  maxTokens?: number
  model?: string
  title?: string
}) {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim()
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured')

  const base = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, '')
  const model = modelOverride || process.env.OPENROUTER_MODEL || 'qwen/qwen3.7-flash'

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://agintication.com',
      'X-Title': title,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      // Flash models may spend tokens on reasoning; disable for reliable content
      reasoning: { effort: 'none' },
    }),
  })

  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string }
    message?: string
    choices?: {
      message?: {
        content?: string | null
        reasoning?: string | null
      }
    }[]
  }
  if (!res.ok) {
    throw new Error(`OpenRouter error: ${data?.error?.message || data?.message || res.statusText}`)
  }

  const msg = data?.choices?.[0]?.message
  const text = (msg?.content || msg?.reasoning || '').trim()
  if (!text) {
    throw new Error('OpenRouter returned an empty reply (no content/reasoning)')
  }
  return text
}

export { buildSystemPrompt, replyTokenBudget } from './agent-prompt'
