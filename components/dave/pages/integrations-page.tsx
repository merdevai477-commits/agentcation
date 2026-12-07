'use client'

import { Chip } from '@heroui/react'
import { PlatformLogo, type PlatformLogoName } from '@/components/brands/platform-logo'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { LoadingState, Panel, StateBlock } from '@/components/dave/ui/kit'
import { LiveConnections } from '@/components/dave/live/live-connections'
import { doctorCopy } from '@/lib/dave/doctor-copy'
import { useDaveStatus } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'

const COMING_SOON: { name: string; logo: PlatformLogoName }[] = [
  { name: 'Sentry', logo: 'sentry' },
  { name: 'Slack', logo: 'slack' },
  { name: 'Linear', logo: 'linear' },
  { name: 'Datadog', logo: 'datadog' },
]

export function IntegrationsPage() {
  const { lang } = useBiznizLang()
  const copy = doctorCopy(lang)
  const t = liveCopy(lang)
  const b = t.board
  const { data, error, loading, refresh } = useDaveStatus()

  return (
    <DoctorPage title={copy.pages.integrations.title} subtitle={copy.pages.integrations.sub}>
      {loading && !data ? (
        <LoadingState />
      ) : !data ? (
        <StateBlock title={t.connections.error} body={error || t.connections.encryptionMissing} />
      ) : (
        <>
          <LiveConnections status={data} refresh={refresh} />
          <Panel title={b.comingSoon}>
            <p className="dv-form-hint">{b.comingBody}</p>
            <ul className="dv-int-list">
              {COMING_SOON.map((item) => (
                <li key={item.name} className="dv-int-row">
                  <span className="dv-int-mark" aria-hidden>
                    <PlatformLogo name={item.logo} size={18} title={item.name} />
                  </span>
                  <div className="dv-int-copy">
                    <strong>{item.name}</strong>
                  </div>
                  <Chip size="sm" variant="soft">
                    {b.comingSoon}
                  </Chip>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}
    </DoctorPage>
  )
}
