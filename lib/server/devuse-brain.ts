import { z } from 'zod'
import { SlidingWindowLimiter } from './rate-limit'

export const DEVUSE_ALLOWED_TOOLS = [
  'open_app',
  'focus_app',
  'open_url',
  'find_project',
  'open_cursor',
  'launch_emulator',
  'run_project_script',
  'ask_in_app',
  'type_text',
  'press_keys',
  'describe_screen',
] as const

export type DevuseAllowedTool = (typeof DEVUSE_ALLOWED_TOOLS)[number]

export const DEVUSE_MAX_TEXT_LEN = 1200

export const BrainRequestSchema = z
  .object({
    taskType: z.literal('plan'),
    text: z.string().trim().min(1).max(DEVUSE_MAX_TEXT_LEN),
    locale: z.string().trim().max(16).optional(),
    candidates: z.array(z.string().trim().min(1).max(120)).max(12).optional(),
    clientVersion: z.string().trim().min(1).max(32),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (/data:image\//i.test(val.text)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Images are not permitted',
        path: ['text'],
      })
    }
  })

export const DEVUSE_MAX_IMAGE_DATA_URL_LEN = 2_500_000
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i

export const BrainDescribeRequestSchema = z
  .object({
    taskType: z.literal('describe'),
    text: z.string().trim().min(1).max(DEVUSE_MAX_TEXT_LEN),
    imageDataUrl: z
      .string()
      .min(32)
      .max(DEVUSE_MAX_IMAGE_DATA_URL_LEN)
      .refine((v) => IMAGE_DATA_URL_RE.test(v), 'Invalid imageDataUrl'),
    locale: z.string().trim().max(16).optional(),
    clientVersion: z.string().trim().min(1).max(32),
  })
  .strict()

export const BrainAnyRequestSchema = z.union([BrainRequestSchema, BrainDescribeRequestSchema])

export type BrainRequest = z.infer<typeof BrainRequestSchema>
export type BrainDescribeRequest = z.infer<typeof BrainDescribeRequestSchema>

const PlanTaskSchema = z
  .object({
    id: z.string().min(1).max(64),
    tool: z.enum(DEVUSE_ALLOWED_TOOLS),
    args: z.record(z.string(), z.unknown()),
    dependsOn: z.array(z.string().min(1).max(64)).max(8).optional(),
    successCheck: z.string().max(200).optional(),
    timeoutMs: z.number().int().min(500).max(60_000).optional(),
    onFail: z.enum(['stop', 'continue', 'retry']).optional(),
  })
  .strict()
  .superRefine((task, ctx) => {
    if (task.tool === 'open_url') {
      const url = task.args.url
      if (typeof url !== 'string' || !url.startsWith('https://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'open_url requires an https:// URL',
          path: ['args', 'url'],
        })
      }
    }
    if (task.tool === 'open_app' || task.tool === 'focus_app') {
      if (typeof task.args.query !== 'string' || task.args.query.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${task.tool} requires a non-empty query`,
          path: ['args', 'query'],
        })
      }
    }
  })

export const BrainPlanResponseSchema = z.union([
  z
    .object({
      notACommand: z.literal(true),
    })
    .strict(),
  z
    .object({
      tasks: z.array(PlanTaskSchema).min(1).max(8),
      clarification: z
        .object({
          question: z.string().min(1).max(240),
          options: z.array(z.string().min(1).max(120)).min(2).max(6),
        })
        .strict()
        .optional(),
    })
    .strict(),
])

export type BrainPlanResponse = z.infer<typeof BrainPlanResponseSchema>

export type BrainErrorCode =
  | 'unauthenticated'
  | 'disabled'
  | 'rate_limited'
  | 'spend_cap_reached'
  | 'provider_error'
  | 'invalid_plan'
  | 'bad_request'

export interface BrainMetadataLog {
  userId: string
  taskType: 'plan' | 'describe'
  model: string
  promptTokens: number
  completionTokens: number
  latencyMs: number
  status: number
  errorCode?: BrainErrorCode
}

export interface BrainProviderResult {
  rawText: string
  promptTokens: number
  completionTokens: number
}

export interface BrainProviderCallInput {
  provider: string
  model: string
  apiKey: string
  systemPrompt: string
  userPrompt: string
  imageDataUrl?: string
  jsonMode?: boolean
  maxOutputTokens: number
  timeoutMs: number
  noRetention: boolean
}

export interface BrainDeps {
  callProvider: (input: BrainProviderCallInput) => Promise<BrainProviderResult>
  logMetadata: (entry: BrainMetadataLog) => void
  logWarning: (message: string) => void
  env: Record<string, string | undefined>
  now: () => number
}

const FIXED_SYSTEM_PROMPT = `You are Devuse Brain, a strict JSON command planner for Windows desktop automation.
Return ONLY valid JSON matching one of:
1) { "notACommand": true }
2) { "tasks": [{ "id": "t1", "tool": "<allowed_tool>", "args": { ... }, "timeoutMs": 10000, "onFail": "stop" }], "clarification"?: { "question": "...", "options": ["..."] } }

Allowed tools:
- open_app: args { "query": string }
- focus_app: args { "query": string }
- open_url: args { "url": "https://..." } (https only)
- find_project: args { "query": string }
- open_cursor: args { "project": string }
- launch_emulator: args { "avd"?: string }
- run_project_script: args { "project": string, "script": string }
- ask_in_app: args { "targetApp": string, "question": string }
- type_text: args { "text": string }
- press_keys: args { "keys": string[] }
- describe_screen: args { "target": "screen" | "active_window" }

Examples (Arabic / Egyptian / Arabizi / English):
- "افتح كرسر وريل واي" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"cursor"}},{"id":"t2","tool":"open_url","args":{"url":"https://railway.app"}}]}
- "afta7 el notepad" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"notepad"}}]}
- "شغل محاكي الاندرويد" -> {"tasks":[{"id":"t1","tool":"launch_emulator","args":{}}]}
- "ازيك يا ديف يوز" -> {"notACommand":true}
Never include markdown fences or explanations.`

const userRateLimiter = new SlidingWindowLimiter(20, 60_000)

let spendDayKey = ''
let dailySpendUsd = 0
let retentionWarned = false

export function resetBrainStateForTest(): void {
  spendDayKey = ''
  dailySpendUsd = 0
  retentionWarned = false
}

function estimateCostUsd(promptTokens: number, completionTokens: number): number {
  return promptTokens * 0.000001 + completionTokens * 0.000003
}

function currentUtcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10)
}

export async function defaultCallProvider(
  input: BrainProviderCallInput,
): Promise<BrainProviderResult> {
  const isOpenRouter = input.provider === 'openrouter'
  const endpoint = isOpenRouter
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.openai.com/v1/chat/completions'

  const userContent = input.imageDataUrl
    ? [
        { type: 'text', text: input.userPrompt },
        { type: 'image_url', image_url: { url: input.imageDataUrl } },
      ]
    : input.userPrompt

  const body: Record<string, unknown> = {
    model: input.model,
    max_tokens: input.maxOutputTokens,
    temperature: 0,
    ...(input.jsonMode !== false ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      { role: 'system', content: input.systemPrompt },
      { role: 'user', content: userContent },
    ],
  }

  if (isOpenRouter && input.noRetention) {
    body.provider = { data_collection: 'deny' }
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(input.timeoutMs),
  })

  if (!res.ok) {
    throw new Error(`Provider HTTP ${res.status}`)
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  const rawText = json.choices?.[0]?.message?.content ?? ''
  return {
    rawText,
    promptTokens: json.usage?.prompt_tokens ?? 0,
    completionTokens: json.usage?.completion_tokens ?? 0,
  }
}

export const defaultBrainDeps: BrainDeps = {
  callProvider: defaultCallProvider,
  logMetadata: (entry) => {
    console.info('[devuse-brain]', JSON.stringify(entry))
  },
  logWarning: (msg) => {
    console.warn('[devuse-brain]', msg)
  },
  env: process.env,
  now: () => Date.now(),
}

function buildUserPrompt(req: BrainRequest): string {
  const parts = [`Command: ${req.text}`]
  if (req.locale) parts.push(`Locale: ${req.locale}`)
  if (req.candidates && req.candidates.length > 0) {
    parts.push(`Candidate app names: ${req.candidates.join(', ')}`)
  }
  return parts.join('\n')
}

export async function handleBrainPlan(
  params: { userId: string | null; rawBody: unknown },
  deps: BrainDeps = defaultBrainDeps,
  limiter: SlidingWindowLimiter = userRateLimiter,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const startedAt = deps.now()

  if (!params.userId) {
    return { status: 401, body: { ok: false, error: 'unauthenticated' } }
  }

  if (deps.env.DEVUSE_ENABLED === 'false') {
    deps.logMetadata({
      userId: params.userId,
      taskType: 'plan',
      model: 'none',
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 503,
      errorCode: 'disabled',
    })
    return { status: 503, body: { ok: false, error: 'disabled' } }
  }

  const parsedReq = BrainAnyRequestSchema.safeParse(params.rawBody)
  if (!parsedReq.success) {
    deps.logMetadata({
      userId: params.userId,
      taskType: 'plan',
      model: 'none',
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 400,
      errorCode: 'bad_request',
    })
    return { status: 400, body: { ok: false, error: 'bad_request' } }
  }

  const taskType = parsedReq.data.taskType

  if (!limiter.check(`devuse:${params.userId}`).allowed) {
    deps.logMetadata({
      userId: params.userId,
      taskType,
      model: 'none',
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 429,
      errorCode: 'rate_limited',
    })
    return { status: 429, body: { ok: false, error: 'rate_limited' } }
  }

  const day = currentUtcDay(deps.now())
  if (spendDayKey !== day) {
    spendDayKey = day
    dailySpendUsd = 0
  }
  const spendCap = Number(deps.env.DEVUSE_DAILY_SPEND_CAP ?? '5')
  if (Number.isFinite(spendCap) && dailySpendUsd >= spendCap) {
    deps.logMetadata({
      userId: params.userId,
      taskType,
      model: 'none',
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 429,
      errorCode: 'spend_cap_reached',
    })
    return { status: 429, body: { ok: false, error: 'spend_cap_reached' } }
  }

  const provider = deps.env.DEVUSE_BRAIN_PROVIDER || 'openrouter'
  const primaryModel =
    taskType === 'describe'
      ? deps.env.DEVUSE_VISION_MODEL ||
        deps.env.DEVUSE_BRAIN_MODEL ||
        deps.env.OPENROUTER_MODEL ||
        'openai/gpt-4o-mini'
      : deps.env.DEVUSE_BRAIN_MODEL || deps.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini'
  const fallbackModel = deps.env.DEVUSE_BRAIN_FALLBACK_MODEL
  const apiKey = deps.env.DEVUSE_BRAIN_API_KEY || deps.env.OPENROUTER_API_KEY || ''
  const maxOutputTokens = Math.max(
    128,
    Math.min(2048, Number(deps.env.DEVUSE_MAX_OUTPUT_TOKENS ?? '800') || 800),
  )

  if (!apiKey) {
    return { status: 503, body: { ok: false, error: 'provider_error' } }
  }

  if (provider !== 'openrouter' && !retentionWarned) {
    retentionWarned = true
    deps.logWarning(
      `Provider "${provider}" cannot enforce OpenRouter data_collection=deny; ensure zero-retention at provider account level.`,
    )
  }

  if (parsedReq.data.taskType === 'describe') {
    const descReq = parsedReq.data
    const langHint = descReq.locale === 'en' ? 'English' : 'Arabic'
    try {
      const out = await deps.callProvider({
        provider,
        model: primaryModel,
        apiKey,
        systemPrompt: `You are Devuse Screen Assistant. Describe what is visible on the screen and explain any error or issue clearly in ${langHint}. Be concise and actionable.`,
        userPrompt: descReq.text,
        imageDataUrl: descReq.imageDataUrl,
        jsonMode: false,
        maxOutputTokens,
        timeoutMs: 25_000,
        noRetention: true,
      })
      dailySpendUsd += estimateCostUsd(out.promptTokens, out.completionTokens)
      deps.logMetadata({
        userId: params.userId,
        taskType: 'describe',
        model: primaryModel,
        promptTokens: out.promptTokens,
        completionTokens: out.completionTokens,
        latencyMs: deps.now() - startedAt,
        status: 200,
      })
      return { status: 200, body: { ok: true, summary: out.rawText.trim() || 'No description returned.' } }
    } catch {
      deps.logMetadata({
        userId: params.userId,
        taskType: 'describe',
        model: primaryModel,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: deps.now() - startedAt,
        status: 502,
        errorCode: 'provider_error',
      })
      return { status: 502, body: { ok: false, error: 'provider_error' } }
    }
  }

  const userPrompt = buildUserPrompt(parsedReq.data)
  let totalPromptTokens = 0
  let totalCompletionTokens = 0
  const modelsToTry = [primaryModel, ...(fallbackModel ? [fallbackModel] : [])]

  for (let attempt = 0; attempt < 2; attempt++) {
    const model = modelsToTry[Math.min(attempt, modelsToTry.length - 1)]!
    try {
      const out = await deps.callProvider({
        provider,
        model,
        apiKey,
        systemPrompt: FIXED_SYSTEM_PROMPT,
        userPrompt,
        maxOutputTokens,
        timeoutMs: 15_000,
        noRetention: true,
      })
      totalPromptTokens += out.promptTokens
      totalCompletionTokens += out.completionTokens
      dailySpendUsd += estimateCostUsd(out.promptTokens, out.completionTokens)

      const parsedJson = JSON.parse(out.rawText) as unknown
      const validated = BrainPlanResponseSchema.safeParse(parsedJson)
      if (validated.success) {
        deps.logMetadata({
          userId: params.userId,
          taskType: 'plan',
          model,
          promptTokens: totalPromptTokens,
          completionTokens: totalCompletionTokens,
          latencyMs: deps.now() - startedAt,
          status: 200,
        })
        return { status: 200, body: { ok: true, plan: validated.data } }
      }
    } catch {
      if (attempt === 0) continue
      deps.logMetadata({
        userId: params.userId,
        taskType: 'plan',
        model,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        latencyMs: deps.now() - startedAt,
        status: 502,
        errorCode: 'provider_error',
      })
      return { status: 502, body: { ok: false, error: 'provider_error' } }
    }
  }

  deps.logMetadata({
    userId: params.userId,
    taskType: 'plan',
    model: primaryModel,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    latencyMs: deps.now() - startedAt,
    status: 502,
    errorCode: 'invalid_plan',
  })
  return { status: 502, body: { ok: false, error: 'invalid_plan' } }
}
