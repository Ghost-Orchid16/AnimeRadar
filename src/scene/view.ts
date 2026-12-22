import painting from './painting.json'

/*
  The camera. Everything is measured in pixels of the finished painting:
  2200 wide, rows -820 (top of the sky) to 1560 (the nearest flowers),
  with the horizon on row 880 and the cherry tree at column 1745.
*/

/** The part of the painting a screen shows. */
export type View = { x: number; y: number; w: number; h: number }

/** How much larger each layer has grown as the camera walked forward. */
export type Dolly = { far: number; mid: number; near: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Upright phones get their own, narrower set of pictures. */
export const isNarrow = (w: number, h: number) => w / h < 0.62

const EDGE = 24 // kept free at both sides, for the wind and the pointer
const MAX_W = painting.width - EDGE * 2

/** t runs from 0, looking up at the sky, to 1, standing in the flowers. */
export function viewAt(t: number, w: number, h: number): View {
  const aspect = w / h
  const narrow = isNarrow(w, h)
  const startH = narrow ? Math.min(2000, 1020 / aspect) : clamp(MAX_W / aspect, 700, 2000)
  const endH = narrow ? startH * 0.86 : Math.min(startH / 1.2, 1560)
  const e = smooth(0, 1, t)
  const vh = mix(startH, endH, e)
  const vw = vh * aspect
  const horizon = narrow ? mix(0.87, 0.66, e) : mix(0.87, 0.57, e)
  const anchor = narrow ? mix(0.56, 0.66, e) : 0.785
  return {
    x: clamp(painting.tree - anchor * vw, EDGE, painting.width - EDGE - vw),
    y: Math.max(painting.top, painting.horizon - horizon * vh),
    w: vw,
    h: vh,
  }
}

export function dollyAt(t: number): Dolly {
  const e = smooth(0, 1, t)
  return { far: 1 + 0.05 * e, mid: 1 + 0.13 * e, near: 1 + 0.28 * e }
}

/** Time of day along the scroll: 0 is noon, 1 golden hour, 2 dusk. */
export const lightAt = (t: number) => smooth(0.16, 0.5, t) + smooth(0.6, 0.92, t)
