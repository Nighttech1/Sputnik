import './HudSwitcher.css'

type Props = {
  label: string
  value: string
  onPrev: () => void
  onNext: () => void
  title?: string
}

/** Chevron HUD control — same language as Flutter year switcher. */
export function HudSwitcher({ label, value, onPrev, onNext, title }: Props) {
  return (
    <div className="hud-switch" title={title ?? label}>
      <span className="hud-switch__label">{label}</span>
      <div className="hud-switch__row">
        <button type="button" className="hud-switch__btn" onClick={onPrev} aria-label={`${label} previous`}>
          ‹
        </button>
        <span className="hud-switch__value">{value}</span>
        <button type="button" className="hud-switch__btn" onClick={onNext} aria-label={`${label} next`}>
          ›
        </button>
      </div>
    </div>
  )
}
