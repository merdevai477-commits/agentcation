'use client'

import { useCallback, useEffect, useState } from 'react'

export type DaveRepoLive = {
  id: string
  fullName: string
  defaultBranch: string
  isPrivate: boolean
  enabled: boolean
  sentryProject: string | null
}

export type RailwayServiceLive = {
  id: string
  name: string
  environment: string | null
  deploymentId: string | null
  deploymentStatus: string | null
  deploymentAt: string | null
  url: string | null
}

export type RailwayProjectLive = {
  id: string
  name: string
  workspaceId: string
  workspaceName: string
  services: RailwayServiceLive[]
}

export type DaveStatus = {
  live: boolean
  daveModel: string
  githubAppConfigured: boolean
  railwayAppConfigured: boolean
  encryptionConfigured: boolean
  github: { id: string; account: string | null; status: string; lastError: string | null } | null
  sentry: {
    id: string
    orgSlug: string
    account: string | null
    baseUrl: string | null
    status: string
    lastError: string | null
    webhookUrl: string
  } | null
  railway: {
    id: string
    account: string | null
    status: string
    lastError: string | null
    projects: RailwayProjectLive[]
  } | null
  repos: DaveRepoLive[]
  counts: { openIncidents: number; pendingApprovals: number }
}

export type LiveIncidentStatus =
  | 'detected'
  | 'investigating'
  | 'awaiting_approval'
  | 'fix_prepared'
  | 'resolved'
  | 'needs_human'

export type LiveIncident = {
  id: string
  title: string
  culprit: string | null
  severity: 'low' | 'medium' | 'high' | 'critical' | string
  status: LiveIncidentStatus | string
  environment: string | null
  sentryProject: string | null
  permalink: string | null
  eventCount: number
  userCount: number
  confidence: number | null
  repo: { id: string; fullName: string } | null
  createdAt: string
  updatedAt: string
}

export type LiveFileChange = { path: string; edits: { find: string; replace: string }[] }

export type LiveProposal = {
  id: string
  incidentId: string
  summary: string
  risk: string
  files: LiveFileChange[]
  tests: string[]
  risks: string[]
  status: 'proposed' | 'approved' | 'rejected' | 'pr_opened' | 'failed' | string
  branch: string | null
  prNumber: number | null
  prUrl: string | null
  note: string | null
  error: string | null
  decidedAt: string | null
  createdAt: string
}

export type LiveStep = { id: string; kind: string; title: string; detail: string | null; createdAt: string }

export type LiveFrame = { filename: string; function: string | null; lineNo: number | null; inApp: boolean }

export type LiveIncidentDetail = LiveIncident & {
  rootCause: string | null
  evidence: {
    exceptionType?: string | null
    exceptionValue?: string | null
    release?: string | null
    frames?: LiveFrame[]
  }
  steps: LiveStep[]
  proposals: LiveProposal[]
}

export type LiveApproval = LiveProposal & { incident: LiveIncident & { rootCause: string | null } }

export type WatchSeverity = 'low' | 'medium' | 'high' | 'critical'

export type WatchTrigger = 'manual' | 'scheduled' | 'post_deploy'

export type WatchReport = {
  id: string
  checkedAt: string
  serviceName: string
  projectName: string
  repoFullName: string | null
  hasError: boolean
  errorType: string
  severity: WatchSeverity
  title: string
  rootCause?: string
  summary: string
  quotedLogs: string[]
  inspectedFiles: string[]
  suggestedFix: string
  editorPrompt?: string
  trigger?: WatchTrigger
  incidentId: string | null
  model: string
}

export type WatchSessionSummary = {
  id: string
  generatedAt: string
  startedAt: string
  endedAt: string
  reason: 'completed' | 'stopped'
  serviceName: string
  projectName: string
  repoFullName: string | null
  totalScans: number
  healthyScans: number
  errorScans: number
  overallStatus: 'healthy' | 'degraded' | 'critical'
  headline: string
  executiveSummary: string
  highlights: string[]
  recommendations: string[]
  editorPrompt?: string
  model: string
}

export type WatchSessionConfig = {
  active: boolean
  durationHours: number
  intervalMinutes: number
  postDeployGuard?: boolean
  startedAt: string
  expiresAt: string
  deploymentId: string
  serviceName: string
  projectName: string
  repoId: string | null
  repoFullName: string | null
  lastRunAt: string | null
  lastError: string | null
  reports: WatchReport[]
  finalSummary: WatchSessionSummary | null
}

const getNotifyWindow = () =>
  typeof window !== 'undefined'
    ? (window as Window & { __daveNotifiedReportId?: string; __daveNotifiedSummaryId?: string })
    : null

/** Records the latest report ID without notifying (used on initial mount to avoid spamming old alerts). */
export function markWatchReportSeen(reportId: string | undefined) {
  const w = getNotifyWindow()
  if (w && reportId) w.__daveNotifiedReportId = reportId
}

/** Sends a rich Windows desktop notification once per unique watch error report ID. */
export function claimWatchReportNotification(report: WatchReport | null | undefined): {
  title: string
  body: string
  route: string
} | null {
  const w = getNotifyWindow()
  if (!w || !report || !report.hasError) return null
  if (w.__daveNotifiedReportId === report.id) return null
  w.__daveNotifiedReportId = report.id
  return {
    title: `[${report.severity.toUpperCase()}] ${report.errorType} · ${report.serviceName}`.slice(0, 115),
    body: `${report.title} — ${report.summary}`.slice(0, 260),
    route: report.incidentId ? `/dashboard/incidents/${report.incidentId}` : '/dashboard/monitoring',
  }
}

export function markWatchSummarySeen(summaryId: string | undefined) {
  const w = getNotifyWindow()
  if (w && summaryId) w.__daveNotifiedSummaryId = summaryId
}

export function claimWatchSummaryNotification(summary: WatchSessionSummary | null | undefined): {
  title: string
  body: string
  route: string
} | null {
  const w = getNotifyWindow()
  if (!w || !summary) return null
  if (w.__daveNotifiedSummaryId === summary.id) return null
  w.__daveNotifiedSummaryId = summary.id
  return {
    title: `Watch complete · ${summary.serviceName} (${summary.overallStatus.toUpperCase()})`.slice(0, 115),
    body: `${summary.headline} — ${summary.totalScans} scans (${summary.errorScans} errors)`.slice(0, 260),
    route: '/dashboard/monitoring',
  }
}

async function daveFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string })?.error || res.statusText)
  return data as T
}

export const daveApi = {
  status: () => daveFetch<DaveStatus & { success: boolean }>('/api/dave/status'),
  syncRepos: () => daveFetch<{ count: number }>('/api/dave/github/sync', { method: 'POST' }),
  updateRepo: (id: string, patch: { enabled?: boolean; sentryProject?: string | null }) =>
    daveFetch(`/api/dave/repos/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  disconnect: (provider: 'github' | 'sentry' | 'railway') =>
    daveFetch(`/api/dave/integrations/${provider}`, { method: 'DELETE' }),
  saveSentry: (body: { orgSlug: string; authToken: string; clientSecret: string; baseUrl?: string }) =>
    daveFetch('/api/dave/sentry', { method: 'POST', body: JSON.stringify(body) }),
  railwayLogs: (deploymentId: string) =>
    daveFetch<{ lines: { timestamp: string | null; message: string; severity: string | null }[] }>(
      `/api/dave/railway/logs?deploymentId=${encodeURIComponent(deploymentId)}`,
    ),
  askLogs: (body: { deploymentId: string; serviceName: string; projectName: string }) =>
    daveFetch<{ summary: string; model: string }>('/api/dave/agent/logs', { method: 'POST', body: JSON.stringify(body) }),
  incidents: () => daveFetch<{ incidents: LiveIncident[] }>('/api/dave/incidents').then((d) => d.incidents),
  incident: (id: string) =>
    daveFetch<{ incident: LiveIncidentDetail }>(`/api/dave/incidents/${encodeURIComponent(id)}`).then(
      (d) => d.incident,
    ),
  investigate: (id: string) =>
    daveFetch(`/api/dave/incidents/${encodeURIComponent(id)}/investigate`, { method: 'POST' }),
  proposals: () => daveFetch<{ proposals: LiveApproval[] }>('/api/dave/proposals').then((d) => d.proposals),
  decide: (id: string, approve: boolean, note?: string) =>
    daveFetch<{ status: string; prUrl?: string }>(`/api/dave/proposals/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      body: JSON.stringify({ approve, note }),
    }),
  getWatch: () => daveFetch<{ session: WatchSessionConfig | null; model: string }>('/api/dave/watch'),
  startWatch: (body: {
    durationHours: number
    intervalMinutes: number
    postDeployGuard?: boolean
    deploymentId: string
    serviceName: string
    projectName: string
    repoId?: string | null
  }) =>
    daveFetch<{ session: WatchSessionConfig; latestReport: WatchReport | null }>('/api/dave/watch', {
      method: 'POST',
      body: JSON.stringify({ action: 'start', ...body }),
    }),
  scanWatch: () =>
    daveFetch<{ session: WatchSessionConfig; latestReport: WatchReport | null }>('/api/dave/watch', {
      method: 'POST',
      body: JSON.stringify({ action: 'scan' }),
    }),
  stopWatch: () =>
    daveFetch<{ session: WatchSessionConfig | null }>('/api/dave/watch', {
      method: 'POST',
      body: JSON.stringify({ action: 'stop' }),
    }),
  chatWatch: (body: {
    question: string
    reportId?: string
    history?: { role: 'user' | 'assistant'; content: string }[]
  }) =>
    daveFetch<{ reply: string; inspectedFiles: string[]; model: string }>('/api/dave/watch/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}

/** Loads data once and re-polls while `pollMs` is set (used while an investigation is running). */
export function useDaveQuery<T>(load: () => Promise<T>, deps: unknown[], pollMs?: number | ((data: T | null) => number | null)) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)

  const refresh = useCallback(async () => {
    try {
      const next = await run()
      setData(next)
      setError(null)
      return next
    } catch (err) {
      setError((err as Error).message)
      return null
    } finally {
      setLoading(false)
    }
  }, [run])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const next = await refresh()
      if (cancelled) return
      const ms = typeof pollMs === 'function' ? pollMs(next) : pollMs
      if (ms) timer = setTimeout(tick, ms)
    }
    void tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh])

  return { data, error, loading, refresh, setData }
}

/** Status is optional context: when it fails (e.g. no DATABASE_URL locally) pages fall back to the sample workspace. */
export function useDaveStatus() {
  return useDaveQuery(daveApi.status, [])
}
