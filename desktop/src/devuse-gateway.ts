import type {
  GatewayErrorCode,
  ModelAdapter,
  ModelDescribeRequest,
  ModelDescribeResponse,
  ModelLocateRequest,
  ModelLocateResponse,
  ModelPlanRequest,
  ModelPlanResponse,
} from '@devuse/engine'
import { z } from 'zod'

const GatewayTaskSchema = z.object({
  id: z.string().min(1).max(64),
  tool: z.string().min(1).max(64),
  args: z.record(z.string(), z.unknown()),
  dependsOn: z.array(z.string()).optional(),
  successCheck: z.string().optional(),
  timeoutMs: z.number().int().optional(),
  onFail: z.enum(['stop', 'continue', 'retry']).optional(),
})

const GatewaySuccessSchema = z.object({
  ok: z.literal(true),
  plan: z.union([
    z.object({ notACommand: z.literal(true) }),
    z.object({
      tasks: z.array(GatewayTaskSchema).min(1).max(8),
      clarification: z
        .object({
          question: z.string(),
          options: z.array(z.string()),
        })
        .optional(),
    }),
  ]),
})

const GatewayDescribeSuccessSchema = z.object({
  ok: z.literal(true),
  summary: z.string().min(1),
})

const GatewayLocateSuccessSchema = z.object({
  ok: z.literal(true),
  target: z.union([
    z.object({
      found: z.literal(true),
      xNorm: z.number().min(0).max(1),
      yNorm: z.number().min(0).max(1),
      label: z.string().min(1),
    }),
    z.object({
      found: z.literal(false),
      reason: z.string().min(1),
    }),
  ]),
})

const GatewayErrorSchema = z.object({
  ok: z.literal(false),
  error: z.enum([
    'unauthenticated',
    'disabled',
    'rate_limited',
    'spend_cap_reached',
    'provider_error',
    'invalid_plan',
    'bad_request',
    'unreachable',
  ]),
  message: z.string().optional(),
})

export type FetchWithSession = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export function sanitizeOutgoingBrainRequest(req: ModelPlanRequest): ModelPlanRequest {
  return {
    taskType: 'plan',
    text: req.text.slice(0, 1200),
    ...(req.locale ? { locale: req.locale } : {}),
    ...(req.candidates && req.candidates.length > 0
      ? { candidates: req.candidates.slice(0, 12) }
      : {}),
    clientVersion: req.clientVersion,
  }
}

export class GatewayBrainAdapter implements ModelAdapter {
  private readonly endpointUrl: string

  constructor(
    serverUrl: string,
    private readonly fetchFn: FetchWithSession,
  ) {
    this.endpointUrl = new URL('/api/devuse/brain', serverUrl).toString()
  }

  async plan(req: ModelPlanRequest): Promise<ModelPlanResponse> {
    const payload = sanitizeOutgoingBrainRequest(req)
    try {
      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(18_000),
      })

      const data = await res.json().catch(() => null)
      if (res.ok) {
        const parsedOk = GatewaySuccessSchema.safeParse(data)
        if (parsedOk.success) {
          return parsedOk.data
        }
        return { ok: false, error: 'invalid_plan' }
      }

      if (res.status === 401) return { ok: false, error: 'unauthenticated' }
      const parsedErr = GatewayErrorSchema.safeParse(data)
      if (parsedErr.success) {
        return parsedErr.data
      }
      const fallbackCode: GatewayErrorCode =
        res.status === 429 ? 'rate_limited' : res.status === 503 ? 'disabled' : 'provider_error'
      return { ok: false, error: fallbackCode }
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }

  async describe(req: ModelDescribeRequest): Promise<ModelDescribeResponse> {
    const payload = {
      taskType: 'describe' as const,
      text: req.text.slice(0, 1200),
      imageDataUrl: req.imageDataUrl,
      ...(req.locale ? { locale: req.locale } : {}),
      clientVersion: req.clientVersion,
    }
    try {
      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(28_000),
      })
      const data = await res.json().catch(() => null)
      if (res.ok) {
        const parsedOk = GatewayDescribeSuccessSchema.safeParse(data)
        if (parsedOk.success) return parsedOk.data
        return { ok: false, error: 'provider_error' }
      }
      if (res.status === 401) return { ok: false, error: 'unauthenticated' }
      const parsedErr = GatewayErrorSchema.safeParse(data)
      if (parsedErr.success) return parsedErr.data
      const fallbackCode: GatewayErrorCode =
        res.status === 429 ? 'rate_limited' : res.status === 503 ? 'disabled' : 'provider_error'
      return { ok: false, error: fallbackCode }
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }

  async locate(req: ModelLocateRequest): Promise<ModelLocateResponse> {
    const payload = {
      taskType: 'locate' as const,
      text: req.text.slice(0, 1200),
      imageDataUrl: req.imageDataUrl,
      ...(req.locale ? { locale: req.locale } : {}),
      clientVersion: req.clientVersion,
    }
    try {
      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(22_000),
      })
      const data = await res.json().catch(() => null)
      if (res.ok) {
        const parsedOk = GatewayLocateSuccessSchema.safeParse(data)
        if (parsedOk.success) return parsedOk.data
        return { ok: false, error: 'invalid_plan' }
      }
      if (res.status === 401) return { ok: false, error: 'unauthenticated' }
      const parsedErr = GatewayErrorSchema.safeParse(data)
      if (parsedErr.success) return parsedErr.data
      const fallbackCode: GatewayErrorCode =
        res.status === 429 ? 'rate_limited' : res.status === 503 ? 'disabled' : 'provider_error'
      return { ok: false, error: fallbackCode }
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }
}
