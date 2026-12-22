export type RGB = [number, number, number]

export function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgba(c: string | RGB, a = 1) {
  const [r, g, b] = typeof c === 'string' ? hex(c) : c
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`
}

/** Linear mix of two hex colours, t in 0..1. */
export function mix(a: string, b: string, t: number, alpha = 1) {
  const x = hex(a)
  const y = hex(b)
  const k = Math.min(1, Math.max(0, t))
  return rgba([x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k], alpha)
}

/** The same mix, as numbers, for building further colours. */
export function mixRgb(a: string, b: string, t: number): RGB {
  const x = hex(a)
  const y = hex(b)
  const k = Math.min(1, Math.max(0, t))
  return [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k]
}
