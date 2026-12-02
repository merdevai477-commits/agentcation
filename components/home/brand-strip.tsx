import { siAnthropic, siGithub, siGooglegemini, siInstagram, siMessenger, siOpenrouter, siSentry, siWhatsapp } from 'simple-icons'

const brands = [siWhatsapp, siInstagram, siMessenger, siGithub, siSentry, siOpenrouter, siAnthropic, siGooglegemini]

export function BrandStrip({ label }: { label: string }) {
  return (
    <div className="brand-strip">
      <p className="brand-strip__label">{label}</p>
      <ul className="brand-strip__row">
        {brands.map((icon) => (
          <li key={icon.slug} className="brand-strip__item" style={{ '--brand': `#${icon.hex}` } as React.CSSProperties}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={icon.path} />
            </svg>
            <span>{icon.title}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
