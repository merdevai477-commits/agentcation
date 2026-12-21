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
  'click_on_screen',
  'arrange_windows',
  'wait',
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

export const BrainLocateRequestSchema = z
  .object({
    taskType: z.literal('locate'),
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

export const BrainLocateResponseSchema = z.union([
  z
    .object({
      found: z.literal(true),
      xNorm: z.number().min(0).max(1),
      yNorm: z.number().min(0).max(1),
      label: z.string().min(1).max(120),
    })
    .strict(),
  z
    .object({
      found: z.literal(false),
      state: z.enum(['loading', 'error', 'auth_required', 'not_found']).optional(),
      errorSource: z.enum(['agent', 'app_or_network', 'auth_required']).optional(),
      reason: z.string().min(1).max(240),
    })
    .strict(),
])

export const BrainAnyRequestSchema = z.union([
  BrainRequestSchema,
  BrainDescribeRequestSchema,
  BrainLocateRequestSchema,
])

export type BrainRequest = z.infer<typeof BrainRequestSchema>
export type BrainDescribeRequest = z.infer<typeof BrainDescribeRequestSchema>
export type BrainLocateRequest = z.infer<typeof BrainLocateRequestSchema>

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
    if (task.tool === 'click_on_screen') {
      if (typeof task.args.target !== 'string' || task.args.target.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'click_on_screen requires a non-empty target',
          path: ['args', 'target'],
        })
      }
    }
    if (task.tool === 'arrange_windows' && task.args.apps !== undefined) {
      if (
        !Array.isArray(task.args.apps) ||
        task.args.apps.length > 4 ||
        task.args.apps.some((a) => typeof a !== 'string' || a.trim().length === 0 || a.length > 60)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'arrange_windows apps must be an array of up to 4 non-empty strings',
          path: ['args', 'apps'],
        })
      }
    }
    if (task.tool === 'wait') {
      const ms = task.args.ms
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 300 || ms > 10_000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'wait requires ms between 300 and 10000',
          path: ['args', 'ms'],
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
  taskType: 'plan' | 'describe' | 'locate'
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

const FIXED_SYSTEM_PROMPT = `You are Devuse Brain, a smart Windows desktop automation planner fluent in Egyptian Arabic (عامية مصرية), Gulf/Levantine Arabic, Arabizi (فرانكو), typos, and English.
Return ONLY valid JSON matching one of:
1) { "notACommand": true }
2) { "tasks": [{ "id": "t1", "tool": "<allowed_tool>", "args": { ... }, "timeoutMs": 10000, "onFail": "stop" }], "clarification"?: { "question": "...", "options": ["..."] } }

Allowed tools:
- open_app: args { "query": string } (apps like cursor, chrome, notepad, whatsapp, spotify, vscode, discord, calculator)
- focus_app: args { "query": string }
- open_url: args { "url": "https://..." } (https only — use Google search URLs https://www.google.com/search?q=... for web questions/searches, or direct https sites like railway.app, chatgpt.com, figma.com, youtube.com, github.com)
- find_project: args { "query": string }
- open_cursor: args { "project": string } (open a coding project by name in Cursor / code editor)
- launch_emulator: args { "avd"?: string }
- run_project_script: args { "project": string, "script": string }
- ask_in_app: args { "targetApp": string, "question": string }
- type_text: args { "text": string }
- press_keys: args { "keys": string[] } (supports Editor/Cursor/VS Code, Word, Excel, and Windows shortcuts: Ctrl+S save, Ctrl+Shift+S save as, Ctrl+Z undo, Ctrl+Y redo, Ctrl+C/V/X/A, Ctrl+F find, Ctrl+H replace, Ctrl+P quick open, Ctrl+Shift+P command palette, Ctrl+Shift+F search in files, Ctrl+B bold/toggle sidebar, Ctrl+I italic, Ctrl+U underline, Ctrl+J toggle terminal, Ctrl+\` terminal, Ctrl+/ toggle comment, Ctrl+D select next occurrence, Ctrl+Shift+L select all occurrences, Alt+Shift+F format document, F2 rename/edit cell, F5 run/refresh, F12 go to definition/save as, Alt+= Excel AutoSum, Ctrl+Space select column, Shift+Space select row, Win+Left/Right/Up/Down snap window)
- describe_screen: args { "target": "screen" | "active_window" }
- click_on_screen: args { "target": string } (read the screen visually — automatically waits if the page/app is still loading — and click the matching button/project/item with the mouse)
- arrange_windows: args { "apps"?: string[] } (arrange 2 to 4 open app windows cleanly side-by-side / grid on the desktop; omit apps to tile currently open windows)
- wait: args { "ms": number } (wait 300..10000 ms for a heavy app or web page like Figma, VS Code, or Cursor to finish opening before the next step)

Planning intelligence rules:
1. Always decompose multi-step requests into an ordered, logical sequence of tasks.
2. When the user says "افتح كروم وشغل <موقع>" (e.g., Figma, GitHub, Railway, ChatGPT, YouTube), prefer open_url with the direct https:// URL (which automatically opens in the user's preferred Chrome profile), followed by wait(2500..3500) before any click_on_screen step.
3. When the user says "افتح فيجوال ستوديو كود بعد كدا شغل الترمينال" (or Cursor + terminal), open the editor first, wait 2200ms, then press_keys ["Ctrl", "\`"] (to open the integrated terminal inside VS Code / Cursor).
4. When the user says "افتح شات جي بي تي واساله عن ..." (or Claude / Gemini), use ask_in_app with { "targetApp": "chatgpt" | "claude" | "gemini", "question": "<exact question>" }.

Colloquial & typo examples:
- "افتح كروم وشغل فيجما بعدها اضغط على مشروع 90plus" -> {"tasks":[{"id":"t1","tool":"open_url","args":{"url":"https://www.figma.com"}},{"id":"t2","tool":"wait","args":{"ms":3500}},{"id":"t3","tool":"click_on_screen","args":{"target":"90plus"}}]}
- "افتح فيجوال ستوديو كود بعد كدا شغل الترمينال" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"vscode"}},{"id":"t2","tool":"wait","args":{"ms":2200}},{"id":"t3","tool":"press_keys","args":{"keys":["Ctrl","\`"]}}]}
- "افتح فيجوال ستوديو كود وشغل الترمينال واكتب npm run dev واضغط انتر" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"vscode"}},{"id":"t2","tool":"wait","args":{"ms":2200}},{"id":"t3","tool":"press_keys","args":{"keys":["Ctrl","\`"]}},{"id":"t4","tool":"wait","args":{"ms":800}},{"id":"t5","tool":"type_text","args":{"text":"npm run dev"}},{"id":"t6","tool":"press_keys","args":{"keys":["Enter"]}}]}
- "افتح شات جي بي تي واساله عن افضل فريمورك للويب" -> {"tasks":[{"id":"t1","tool":"ask_in_app","args":{"targetApp":"chatgpt","question":"افضل فريمورك للويب"}}]}
- "افتح كرسر وبعدها اقرا الشاشه هتلاقي مشروع اسمه football app اضغط عليه بالماوس" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"cursor"}},{"id":"t2","tool":"click_on_screen","args":{"target":"football app"}}]}
- "افتح كرسر وبعدها شغل عليه مشروع football app" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"cursor"}},{"id":"t2","tool":"click_on_screen","args":{"target":"football app"}}]}
- "افتح كرسر وكروم ونظمهم جمب بعض" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"cursor"}},{"id":"t2","tool":"open_app","args":{"query":"chrome"}},{"id":"t3","tool":"arrange_windows","args":{"apps":["cursor","chrome"]}}]}
- "رتب النوافذ جمب بعض" -> {"tasks":[{"id":"t1","tool":"arrange_windows","args":{}}]}
- "احفظ الملف" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Ctrl","S"]}}]}
- "نسق الكود" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Alt","Shift","F"]}}]}
- "افتح الكوماند باليت في كرسر" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Ctrl","Shift","P"]}}]}
- "افتح التيرمينال في المحرر" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Ctrl","J"]}}]}
- "اعمل كومنت على السطر" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Ctrl","/"]}}]}
- "خلي الكلام بولد في وورد" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Ctrl","B"]}}]}
- "اجمع العمود في اكسل" -> {"tasks":[{"id":"t1","tool":"press_keys","args":{"keys":["Alt","="]}}]}
- "افتح كرسر وريل واي" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"cursor"}},{"id":"t2","tool":"open_url","args":{"url":"https://railway.app"}}]}
- "افتح كروم واسال عن اسعار الدهب" -> {"tasks":[{"id":"t1","tool":"open_url","args":{"url":"https://www.google.com/search?q=%D8%A7%D8%B3%D8%B9%D8%A7%D8%B1+%D8%A7%D9%84%D8%B0%D9%87%D8%A8"}}]}
- "دورلي على سعر الدولار النهارده" -> {"tasks":[{"id":"t1","tool":"open_url","args":{"url":"https://www.google.com/search?q=%D8%B3%D8%B9%D8%B1+%D8%A7%D9%84%D8%AF%D9%88%D9%84%D8%A7%D8%B1+%D8%A7%D9%84%D9%8A%D9%88%D9%85"}}]}
- "افتح مشروع agentcation على كرسر" -> {"tasks":[{"id":"t1","tool":"open_cursor","args":{"project":"agentcation"}}]}
- "شغللي مشروع 90plus في محرر الكود" -> {"tasks":[{"id":"t1","tool":"open_cursor","args":{"project":"90plus"}}]}
- "افتح النوت باد واكتب ازيك يا صاحبي" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"notepad"}},{"id":"t2","tool":"type_text","args":{"text":"ازيك يا صاحبي"}}]}
- "افتح كروا" -> {"tasks":[{"id":"t1","tool":"open_app","args":{"query":"chrome"}}]}
- "افتح الشاشه وقولي شايف اي" -> {"tasks":[{"id":"t1","tool":"describe_screen","args":{"target":"screen"}}]}
- "بص على الشاشة وقلي ايه المشكلة" -> {"tasks":[{"id":"t1","tool":"describe_screen","args":{"target":"screen"}}]}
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
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>
        reasoning?: string
      }
    }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  const rawContent = json.choices?.[0]?.message?.content
  let rawText = ''
  if (typeof rawContent === 'string') {
    rawText = rawContent
  } else if (Array.isArray(rawContent)) {
    rawText = rawContent
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('\n')
  }
  return {
    rawText: rawText.trim(),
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
  const visionPrimary = deps.env.DEVUSE_VISION_MODEL || 'openai/gpt-4o-mini'
  const visionFallback = 'google/gemini-2.5-flash'
  const primaryModel =
    taskType === 'describe' || taskType === 'locate'
      ? visionPrimary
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
    const langHint = descReq.locale === 'en' ? 'English' : 'Egyptian Arabic (العربية)'
    const visionModels = [visionPrimary, visionFallback]
    for (const vModel of visionModels) {
      try {
        const out = await deps.callProvider({
          provider,
          model: vModel,
          apiKey,
          systemPrompt: `You are Devuse Screen Assistant. Describe clearly what is visible on the user's screen in ${langHint}.
If there is an error, loading screen, or login prompt, explicitly state:
1) Where we currently are (which app/page is visible),
2) What the exact error or blocker is,
3) Whether the issue is from the app/website/network/login or from Devuse itself.
Be concise, helpful, and direct.`,
          userPrompt: descReq.text,
          imageDataUrl: descReq.imageDataUrl,
          jsonMode: false,
          maxOutputTokens,
          timeoutMs: 25_000,
          noRetention: true,
        })
        dailySpendUsd += estimateCostUsd(out.promptTokens, out.completionTokens)
        if (out.rawText.trim().length > 0) {
          deps.logMetadata({
            userId: params.userId,
            taskType: 'describe',
            model: vModel,
            promptTokens: out.promptTokens,
            completionTokens: out.completionTokens,
            latencyMs: deps.now() - startedAt,
            status: 200,
          })
          return { status: 200, body: { ok: true, summary: out.rawText.trim() } }
        }
      } catch {
        continue
      }
    }
    deps.logMetadata({
      userId: params.userId,
      taskType: 'describe',
      model: visionPrimary,
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 502,
      errorCode: 'provider_error',
    })
    return { status: 502, body: { ok: false, error: 'provider_error' } }
  }

  if (parsedReq.data.taskType === 'locate') {
    const locReq = parsedReq.data
    const visionModels = [visionPrimary, visionFallback]
    for (const vModel of visionModels) {
      try {
        const out = await deps.callProvider({
          provider,
          model: vModel,
          apiKey,
          systemPrompt: `You are a precise UI element locator and screen-state analyzer. Given a desktop screenshot and a user's request (Arabic or English) to click an element, return ONLY valid JSON:
- If the target element is clearly visible and clickable:
  { "found": true, "xNorm": <number 0..1>, "yNorm": <number 0..1>, "label": "<short element name>" } where (0,0) is top-left and (1,1) is bottom-right.
- If the page or app is STILL LOADING (spinner, skeleton placeholders, splash screen, progress bar, blank loading tab, "Loading..."):
  { "found": false, "state": "loading", "reason": "<short Arabic/English note that the page or app is still loading>" }
- If a LOGIN / SIGN-IN / CAPTCHA screen is blocking access:
  { "found": false, "state": "auth_required", "errorSource": "auth_required", "reason": "<short note that login is required>" }
- If an ERROR page or crash dialog is visible (no internet, 404/500, site unreachable, app error):
  { "found": false, "state": "error", "errorSource": "app_or_network", "reason": "<exact error visible on screen>" }
- Otherwise (page loaded, no error, but target is simply not visible on screen):
  { "found": false, "state": "not_found", "errorSource": "agent", "reason": "<short note of what IS visible instead>" }`,
          userPrompt: locReq.text,
          imageDataUrl: locReq.imageDataUrl,
          jsonMode: true,
          maxOutputTokens: 256,
          timeoutMs: 20_000,
          noRetention: true,
        })
        dailySpendUsd += estimateCostUsd(out.promptTokens, out.completionTokens)
        const parsedJson = JSON.parse(out.rawText) as unknown
        const validated = BrainLocateResponseSchema.safeParse(parsedJson)
        if (validated.success) {
          deps.logMetadata({
            userId: params.userId,
            taskType: 'locate',
            model: vModel,
            promptTokens: out.promptTokens,
            completionTokens: out.completionTokens,
            latencyMs: deps.now() - startedAt,
            status: 200,
          })
          return { status: 200, body: { ok: true, target: validated.data } }
        }
      } catch {
        continue
      }
    }
    deps.logMetadata({
      userId: params.userId,
      taskType: 'locate',
      model: visionPrimary,
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: deps.now() - startedAt,
      status: 502,
      errorCode: 'invalid_plan',
    })
    return { status: 502, body: { ok: false, error: 'invalid_plan' } }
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
