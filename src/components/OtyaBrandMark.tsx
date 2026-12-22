'use client'

type Props = {
  size?: number
  thinking?: boolean
  ai?: boolean
  className?: string
  label?: string
  product?: 'opoint' | 'omy-play' | 'otya-os' | 'ohub' | 'oid'
}

/** Canonical Otya identity shared with the Android app. */
export function OtyaBrandMark({ size = 36, thinking = false, ai = false, className = '', label, product }: Props) {
  // Historical media recovery retains its recognizable artwork; active surfaces share Otya.
  const productLabels = { opoint: 'Atlas', 'omy-play': 'Omy Play (legacy)', 'otya-os': 'Otya', ohub: 'Otya documentation', oid: 'Otya account' } as const
  const accessibleLabel = label ?? (product ? productLabels[product] : ai ? 'O owner workspace' : 'Otya')
  return <img
    src={product === 'omy-play' ? '/otya-product-omy-play.webp' : '/otya-app-icon.webp'}
    width={size}
    height={size}
    alt={accessibleLabel || 'Otya'}
    aria-label={accessibleLabel || undefined}
    className={`block shrink-0 object-contain ${thinking ? 'otya-brand-thinking' : ''} ${className}`}
    style={{ width: size, height: size, background: 'transparent' }}
  />
}
