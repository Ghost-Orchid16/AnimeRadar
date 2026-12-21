type Props = { value: number; size?: 'md' | 'lg' }

/** The match score, pressed onto the page like a vermilion seal. */
export function Hanko({ value, size = 'md' }: Props) {
  return (
    <div className={`hanko hanko--${size}`} role="img" aria-label={`${value}% match`}>
      <span className="hanko__kanji" aria-hidden="true">合</span>
      <span className="hanko__num" aria-hidden="true">
        {value}
        <small>%</small>
      </span>
    </div>
  )
}
