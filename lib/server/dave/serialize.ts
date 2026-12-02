import type { Prisma } from '@prisma/client'
import type { FileChange } from './github'

type Incident = Prisma.DaveIncidentGetPayload<{ include: { repo: true } }>
type Proposal = Prisma.DaveFixProposalGetPayload<object>
type Step = Prisma.DaveStepGetPayload<object>

export function incidentSummary(i: Incident) {
  return {
    id: i.id,
    title: i.title,
    culprit: i.culprit,
    severity: i.severity,
    status: i.status,
    environment: i.environment,
    sentryProject: i.sentryProject,
    permalink: i.permalink,
    eventCount: i.eventCount,
    userCount: i.userCount,
    confidence: i.confidence,
    repo: i.repo ? { id: i.repo.id, fullName: i.repo.fullName } : null,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  }
}

export function proposalJson(p: Proposal) {
  return {
    id: p.id,
    incidentId: p.incidentId,
    summary: p.summary,
    risk: p.risk,
    files: p.files as unknown as FileChange[],
    tests: (p.tests as string[]) ?? [],
    risks: (p.risks as string[]) ?? [],
    status: p.status,
    branch: p.branch,
    prNumber: p.prNumber,
    prUrl: p.prUrl,
    note: p.note,
    error: p.error,
    decidedAt: p.decidedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }
}

export function stepJson(s: Step) {
  return { id: s.id, kind: s.kind, title: s.title, detail: s.detail, createdAt: s.createdAt.toISOString() }
}
