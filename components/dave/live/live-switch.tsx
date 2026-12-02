'use client'

import type { ReactNode } from 'react'
import { LoadingState } from '@/components/dave/ui/kit'
import { useDaveStatus } from '@/lib/dave/live-api'
import { DaveApprovalsPage } from '@/components/dave/approvals-page'
import { IncidentsPage } from '@/components/dave/pages/incidents-page'
import { LiveApprovalsPage } from './live-approvals'
import { LiveIncidentsPage } from './live-incidents'

/** Live data once GitHub or Sentry is connected; the sample workspace otherwise (or when the API is unavailable). */
function LiveSwitch({ live, sample }: { live: ReactNode; sample: ReactNode }) {
  const { data, loading } = useDaveStatus()
  if (loading) return <LoadingState />
  return <>{data?.live ? live : sample}</>
}

export function IncidentsSwitch() {
  return <LiveSwitch live={<LiveIncidentsPage />} sample={<IncidentsPage />} />
}

export function ApprovalsSwitch() {
  return <LiveSwitch live={<LiveApprovalsPage />} sample={<DaveApprovalsPage />} />
}
