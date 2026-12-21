import type { ReactNode } from 'react'

type Props = { children: ReactNode; tail?: 'left' | 'right' | 'none'; className?: string }

/** A manga speech balloon with an inked tail. */
export function Bubble({ children, tail = 'left', className = '' }: Props) {
  return (
    <div className={`bubble bubble--tail-${tail} ${className}`}>
      {children}
      {tail !== 'none' && (
        <svg className="bubble__tail" viewBox="0 0 40 34" aria-hidden="true">
          <path d="M2 0 C 10 14, 22 26, 38 33 C 28 22, 24 10, 26 0" />
        </svg>
      )}
    </div>
  )
}
