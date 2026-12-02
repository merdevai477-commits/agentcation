import { prisma } from '@/lib/server/prisma'
import { decryptJson } from '@/lib/server/dave/crypto'
import { addStep, startInvestigation } from '@/lib/server/dave/investigate'
import { severityFromLevel, verifySentrySignature, type SentrySecrets } from '@/lib/server/dave/sentry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DAILY_LIMIT = Math.max(1, Number(process.env.DAVE_MAX_INVESTIGATIONS_PER_DAY) || 20)

type IssuePayload = {
  action?: string
  data?: {
    issue?: {
      id?: string | number
      title?: string
      culprit?: string | null
      level?: string
      status?: string
      web_url?: string
      permalink?: string
      count?: string | number
      userCount?: number
      firstSeen?: string
      project?: { slug?: string }
    }
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request, { params }: { params: Promise<{ integrationId: string }> }) {
  const { integrationId } = await params
  const raw = await req.text()
  if (!UUID.test(integrationId)) return new Response('Not found', { status: 404 })

  const integration = await prisma.daveIntegration.findUnique({ where: { id: integrationId } })
  if (!integration || integration.provider !== 'sentry') return new Response('Not found', { status: 404 })

  let secrets: SentrySecrets
  try {
    secrets = decryptJson<SentrySecrets>(integration.secretEnc)
  } catch {
    return new Response('Integration misconfigured', { status: 503 })
  }
  if (!verifySentrySignature(raw, req.headers.get('sentry-hook-signature'), secrets.clientSecret)) {
    return new Response('Invalid signature', { status: 401 })
  }

  if (req.headers.get('sentry-hook-resource') !== 'issue') return Response.json({ ok: true, ignored: true })

  let payload: IssuePayload
  try {
    payload = JSON.parse(raw) as IssuePayload
  } catch {
    return new Response('Bad JSON', { status: 400 })
  }
  const issue = payload.data?.issue
  const issueId = issue?.id != null ? String(issue.id) : ''
  if (!issue || !issueId) return Response.json({ ok: true, ignored: true })

  const { organizationId } = integration
  const where = { organizationId_source_externalId: { organizationId, source: 'sentry', externalId: issueId } }

  if (payload.action === 'resolved') {
    const existing = await prisma.daveIncident.findUnique({ where })
    if (existing) {
      await prisma.daveIncident.update({ where: { id: existing.id }, data: { status: 'resolved' } })
      await addStep(existing.id, 'detect', 'Resolved in Sentry')
    }
    return Response.json({ ok: true })
  }
  if (payload.action !== 'created' && payload.action !== 'unresolved') {
    return Response.json({ ok: true, ignored: true })
  }

  const fields = {
    title: String(issue.title || 'Untitled error').slice(0, 512),
    culprit: issue.culprit ? String(issue.culprit).slice(0, 512) : null,
    severity: severityFromLevel(issue.level),
    sentryProject: issue.project?.slug ?? null,
    permalink: (issue.web_url || issue.permalink || null)?.slice(0, 1024) ?? null,
    eventCount: Number(issue.count) || 0,
    userCount: Number(issue.userCount) || 0,
  }

  const existing = await prisma.daveIncident.findUnique({ where })
  if (existing && existing.status !== 'resolved') {
    await prisma.daveIncident.update({ where: { id: existing.id }, data: fields })
    return Response.json({ ok: true, deduped: true })
  }

  const incident = existing
    ? await prisma.daveIncident.update({
        where: { id: existing.id },
        data: { ...fields, status: 'detected', evidence: {} },
      })
    : await prisma.daveIncident.create({
        data: {
          organizationId,
          source: 'sentry',
          externalId: issueId,
          firstSeenAt: issue.firstSeen ? new Date(issue.firstSeen) : null,
          ...fields,
        },
      })
  await addStep(incident.id, 'detect', existing ? 'Regression reported by Sentry' : 'New issue reported by Sentry')

  const since = new Date(Date.now() - 24 * 60 * 60_000)
  const today = await prisma.daveStep.count({
    where: { kind: 'analysis', createdAt: { gte: since }, incident: { organizationId } },
  })
  if (today >= DAILY_LIMIT) {
    await addStep(incident.id, 'error', 'Daily investigation limit reached', `Limit: ${DAILY_LIMIT} per 24h. Re-run manually later.`)
    await prisma.daveIncident.update({ where: { id: incident.id }, data: { status: 'needs_human' } })
    return Response.json({ ok: true, limited: true })
  }

  startInvestigation(incident.id)
  return Response.json({ ok: true, incidentId: incident.id })
}
