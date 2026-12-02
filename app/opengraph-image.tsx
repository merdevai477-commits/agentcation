import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'

export const alt = 'Agentication — AI agents for customer chat and engineering'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OpengraphImage() {
  const logo = await readFile(join(process.cwd(), 'public/logo-mark.svg'))
  const logoSrc = `data:image/svg+xml;base64,${logo.toString('base64')}`

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px 80px',
          background: 'radial-gradient(circle at 80% 20%, #12305c 0%, #05070d 55%, #000 100%)',
          color: '#f8fafc',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <img src={logoSrc} width={72} height={72} alt="" />
          <span style={{ fontSize: 40, fontWeight: 600, letterSpacing: -1 }}>Agentication</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: 68, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
            <span>Answer customers instantly.</span>
            <span style={{ color: '#7dd3fc' }}>Fix bugs before users notice.</span>
          </div>
          <span style={{ fontSize: 28, color: '#94a3b8' }}>
            Dev Business for WhatsApp, Instagram and Messenger · Dev Doctor for Sentry and GitHub
          </span>
        </div>
        <div style={{ display: 'flex', gap: 16, fontSize: 22, color: '#cbd5e1' }}>
          <span style={{ border: '1px solid rgba(125,211,252,.35)', borderRadius: 999, padding: '8px 18px' }}>Arabic & English</span>
          <span style={{ border: '1px solid rgba(125,211,252,.35)', borderRadius: 999, padding: '8px 18px' }}>Human approval on every action</span>
          <span style={{ border: '1px solid rgba(125,211,252,.35)', borderRadius: 999, padding: '8px 18px' }}>agintication.com</span>
        </div>
      </div>
    ),
    size,
  )
}
