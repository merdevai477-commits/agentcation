'use client'

import { LiveApprovalsPage } from './live-approvals'
import { LiveIncidentsPage } from './live-incidents'

/** Incidents and approvals always come from the account database. */
export function IncidentsSwitch() {
  return <LiveIncidentsPage />
}

export function ApprovalsSwitch() {
  return <LiveApprovalsPage />
}
