import { between, fbm, mulberry32, noise1D, pick, type Rng } from './random'
import { mix, mixRgb, rgba } from './color'

/*
  Painting primitives for the anime backgrounds. Everything is drawn once
  into canvases at the screen's own resolution; motion happens afterwards
  by moving those canvases, so nothing here runs per frame.
*/

const TAU = Math.PI * 2

export function sizeCanvas(cv: HTMLCanvasElement, w: number, h: number, maxDpr = 2) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  cv.width = Math.max(1, Math.round(w * dpr))
  cv.height = Math.max(1, Math.round(h * dpr))
  cv.style.width = `${w}px`
  cv.style.height = `${h}px`
  const ctx = cv.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return ctx
}

function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.fill()
}

/* ---------------- Clouds ---------------- */

export type CloudLight = {
  shade: string
  lit: string
  hi: string
  under: string
  /** Unit vector pointing toward the light. */
  dir: [number, number]
  /** How strongly each bump is modelled, 0..1. */
  relief: number
}

/** Noon: white crowns, lavender-blue shadow, blush toward the base. */
export const DAY_LIGHT: CloudLight = {
  shade: '#aebde0',
  lit: '#f5f8fd',
  hi: '#ffffff',
  under: '#f7cfd8',
  dir: [-0.5, -0.86],
  relief: 1,
}

/** Sunset: mauve bodies lit peach and gold from below. */
export const SUNSET_LIGHT: CloudLight = {
  shade: '#8f7aa4',
  lit: '#ffb497',
  hi: '#ffe0a8',
  under: '#ff9a7c',
  dir: [0.55, 0.83],
  relief: 0.42,
}

export type Tower = { t: number; h: number; s: number }
export type CloudSpec = { x: number; base: number; w: number; h: number; towers: Tower[]; seed: number }

type Puff = { x: number; y: number; r: number }

function buildPuffs(rng: Rng, s: CloudSpec): Puff[] {
  const puffs: Puff[] = []
  const left = s.x - s.w / 2
  const profile = (t: number) => {
    let v = 0
    for (const tw of s.towers) v = Math.max(v, tw.h * Math.exp(-((t - tw.t) ** 2) / (2 * tw.s * tw.s)))
    return v
  }
  const minR = Math.max(4, s.h * 0.2, s.w * 0.022)
  let t = 0.01
  while (t < 0.99) {
    const edge = Math.min(1, Math.min(t, 1 - t) / 0.1)
    const hh = Math.max(profile(t), 0.16 * edge) * s.h
    const big = rng() < 0.18 ? 1.35 : 1
    const rTop = Math.min(Math.max(hh * 0.25, minR), s.w * 0.09) * between(rng, 0.78, 1.25) * big
    const x = left + t * s.w
    let y = s.base - hh + rTop
    let r = rTop
    let first = true
    while (y < s.base + r * 0.4) {
      puffs.push({ x: x + (first ? 0 : between(rng, -0.4, 0.4) * r), y, r })
      first = false
      y += r * between(rng, 0.85, 1.15)
      r *= between(rng, 1.05, 1.2)
    }
    t += (rTop / s.w) * between(rng, 0.6, 0.9)
  }
  return puffs
}

export function paintCloud(ctx: CanvasRenderingContext2D, spec: CloudSpec, light: CloudLight) {
  const rng = mulberry32(spec.seed)
  const puffs = buildPuffs(rng, spec)
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  for (const p of puffs) {
    x0 = Math.min(x0, p.x - p.r)
    x1 = Math.max(x1, p.x + p.r)
    y0 = Math.min(y0, p.y - p.r)
  }
  const y1 = spec.base
  const pad = 6
  const dpr = ctx.getTransform().a || 1
  const pw = Math.max(1, Math.ceil((x1 - x0 + pad * 2) * dpr))
  const ph = Math.max(1, Math.ceil((y1 - y0 + pad * 2) * dpr))
  const make = () => {
    const cv = document.createElement('canvas')
    cv.width = pw
    cv.height = ph
    const c = cv.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, (pad - x0) * dpr, (pad - y0) * dpr)
    return [cv, c] as const
  }
  const stamp = (c: CanvasRenderingContext2D, img: HTMLCanvasElement, ox = 0, oy = 0) => {
    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.drawImage(img, ox, oy)
    c.restore()
  }

  // 1. Silhouette, cut flat along the base the way cumulus sits on the air.
  const [maskCv, m] = make()
  m.fillStyle = '#fff'
  for (const p of puffs) disc(m, p.x, p.y, p.r)
  m.clearRect(x0 - pad, y1, x1 - x0 + pad * 2, 1e5)

  // 2. One broad gradient across the whole body, light side to shadow side.
  const [cv, c] = make()
  stamp(c, maskCv)
  c.globalCompositeOperation = 'source-in'
  const [dx, dy] = light.dir
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const R = Math.hypot(x1 - x0, y1 - y0) / 2
  const body = c.createLinearGradient(cx + dx * R, cy + dy * R, cx - dx * R, cy - dy * R)
  body.addColorStop(0, light.lit)
  body.addColorStop(0.55, mix(light.lit, light.shade, 0.4))
  body.addColorStop(1, light.shade)
  c.fillStyle = body
  c.fillRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2)

  // 3. Billows, back to front: a soft shadow on the far side of each,
  //    then its lit face, so every bump reads as a rounded form.
  c.globalCompositeOperation = 'source-atop'
  const span = Math.max(1, y1 - y0)
  const fromBelow = dy > 0
  // Small clouds are seen from far away: less modelling, smoother.
  const relief = light.relief * Math.min(1, spec.h / 150)
  const sorted = [...puffs].sort((p, q) => p.y - q.y)
  for (const p of sorted) {
    const t = (p.y - y0) / span
    const warm = fromBelow ? Math.pow(t, 0.9) : Math.pow(t, 1.8) * 0.7
    const sx = p.x - dx * p.r * 0.3
    const sy = p.y - dy * p.r * 0.3
    const sg = c.createRadialGradient(sx, sy, p.r * 0.3, sx, sy, p.r * 1.05)
    sg.addColorStop(0, rgba(light.shade, 0))
    sg.addColorStop(0.72, rgba(light.shade, 0.34 * relief))
    sg.addColorStop(1, rgba(light.shade, 0))
    c.fillStyle = sg
    disc(c, sx, sy, p.r * 1.05)

    const lit = mixRgb(light.lit, light.under, warm)
    const lx = p.x + dx * p.r * 0.18
    const ly = p.y + dy * p.r * 0.18
    const lg = c.createRadialGradient(lx, ly, 0, lx, ly, p.r * 0.9)
    lg.addColorStop(0, rgba(lit, 0.35 + 0.6 * relief))
    lg.addColorStop(0.5, rgba(lit, 0.25 + 0.53 * relief))
    lg.addColorStop(1, rgba(lit, 0))
    c.fillStyle = lg
    disc(c, lx, ly, p.r * 0.9)
  }

  // 4. Bright crowns where the light lands first.
  for (const p of sorted) {
    const t = (p.y - y0) / span
    const exposure = fromBelow ? t : 1 - t
    if (exposure < 0.4) continue
    const hx = p.x + dx * p.r * 0.45
    const hy = p.y + dy * p.r * 0.45
    const g = c.createRadialGradient(hx, hy, 0, hx, hy, p.r * 0.5)
    g.addColorStop(0, rgba(light.hi, 0.85 * exposure * (0.25 + 0.75 * relief)))
    g.addColorStop(1, rgba(light.hi, 0))
    c.fillStyle = g
    disc(c, hx, hy, p.r * 0.5)
  }

  // 5. Tint toward the base by day; shade the tops when the sun is low.
  const tg = fromBelow
    ? c.createLinearGradient(0, y0, 0, y0 + span * 0.6)
    : c.createLinearGradient(0, y1, 0, y1 - span * 0.45)
  tg.addColorStop(0, fromBelow ? rgba(light.shade, 0.5) : rgba(light.under, 0.5))
  tg.addColorStop(1, rgba(fromBelow ? light.shade : light.under, 0))
  c.fillStyle = tg
  c.fillRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, span + pad * 2)

  // 6. A crisp rim of light along the edge that faces the sun:
  //    the silhouette minus itself nudged away from the light.
  const [rimCv, r] = make()
  stamp(r, maskCv)
  const k = Math.max(1.6, Math.min(4, spec.h * 0.012)) * dpr
  r.save()
  r.setTransform(1, 0, 0, 1, 0, 0)
  r.globalCompositeOperation = 'destination-out'
  r.drawImage(maskCv, -dx * k, -dy * k)
  r.globalCompositeOperation = 'source-in'
  r.fillStyle = light.hi
  r.fillRect(0, 0, pw, ph)
  r.restore()
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 0.9
  stamp(c, rimCv)
  c.globalAlpha = 1

  ctx.drawImage(cv, x0 - pad, y0 - pad, pw / dpr, ph / dpr)
}

/* ---------------- Mountains ---------------- */

export type RangeSpec = {
  w: number
  baseY: number
  amp: number
  freq: number
  seed: number
  top: string
  bottom: string
  lit: string
  floor: number
  sharp?: number
}

export function paintRange(c: CanvasRenderingContext2D, s: RangeSpec) {
  const n = noise1D(s.seed)
  const pts: [number, number][] = []
  for (let x = -20; x <= s.w + 20; x += 2) {
    const v = fbm(n, (x / s.w) * s.freq + 7.3, 6)
    const shaped = Math.max(0, (v - 0.3) / 0.42)
    const peak = Math.pow(shaped, s.sharp ?? 1.6)
    pts.push([x, s.baseY - s.amp * (0.12 + 0.88 * peak)])
  }
  c.save()
  c.beginPath()
  c.moveTo(-20, s.floor)
  for (const [x, y] of pts) c.lineTo(x, y)
  c.lineTo(s.w + 20, s.floor)
  c.closePath()
  const g = c.createLinearGradient(0, s.baseY - s.amp, 0, s.baseY + (s.floor - s.baseY) * 0.35)
  g.addColorStop(0, s.top)
  g.addColorStop(1, s.bottom)
  c.fillStyle = g
  c.fill()
  c.clip()

  // A thin sunlit line along the ridge.
  c.strokeStyle = rgba(s.lit, 0.55)
  c.lineWidth = 1.5
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y + 1) : c.moveTo(x, y + 1)))
  c.stroke()
  c.restore()
  return pts
}

export function paintMist(c: CanvasRenderingContext2D, w: number, y: number, h: number, colour: string, alpha: number) {
  const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2)
  g.addColorStop(0, rgba(colour, 0))
  g.addColorStop(0.5, rgba(colour, alpha))
  g.addColorStop(1, rgba(colour, 0))
  c.fillStyle = g
  c.fillRect(0, y - h / 2, w, h)
}

/* ---------------- Hills ---------------- */

export type HillSpec = {
  base: number
  amp: number
  freq: number
  phase: number
  top: string
  bottom: string
  seed: number
}

const GRASS = ['#5aa846', '#76c04f', '#8fcd57', '#4a983f', '#a6d960', '#3f8a3c']
const SPECKS = ['#ffffff', '#ffd3de', '#f7a0b5', '#ff7f86', '#fff2b0']

export function paintHill(c: CanvasRenderingContext2D, w: number, h: number, s: HillSpec, detail = 1) {
  const rng = mulberry32(s.seed)
  const n = noise1D(s.seed + 3)
  const ridge = (x: number) =>
    s.base -
    s.amp * (0.5 + 0.5 * Math.sin((x / w) * TAU * s.freq + s.phase)) -
    (fbm(n, (x / w) * 6, 3) - 0.5) * s.amp * 0.5
  c.save()
  c.beginPath()
  c.moveTo(-10, h)
  for (let x = -10; x <= w + 10; x += 4) c.lineTo(x, ridge(x))
  c.lineTo(w + 10, h)
  c.closePath()
  const top = s.base - s.amp
  const g = c.createLinearGradient(0, top, 0, Math.min(h, s.base + s.amp * 3))
  g.addColorStop(0, s.top)
  g.addColorStop(1, s.bottom)
  c.fillStyle = g
  c.fill()
  c.clip()

  // Broad light and cloud-shadow patches, like paint laid in with a wide brush.
  for (let i = 0; i < 9; i++) {
    const x = between(rng, 0, w)
    const y = ridge(x) + between(rng, 10, s.amp * 2)
    const rx = between(rng, w * 0.06, w * 0.18)
    c.fillStyle = rng() < 0.5 ? rgba('#e6f59a', 0.16) : rgba('#2f6f3a', 0.1)
    c.beginPath()
    c.ellipse(x, y, rx, rx * 0.22, 0, 0, TAU)
    c.fill()
  }

  // Grass texture: many short strokes, denser and longer toward the viewer.
  const strokes = Math.round((w * (h - top)) / 70 * detail)
  c.lineCap = 'round'
  for (let i = 0; i < strokes; i++) {
    const x = between(rng, -5, w + 5)
    const ry = ridge(x)
    const y = ry + Math.pow(rng(), 1.4) * (h - ry)
    const near = Math.min(1, (y - ry) / Math.max(1, h - ry))
    const len = 2 + near * 7 + rng() * 3
    c.strokeStyle = rgba(pick(rng, GRASS), 0.35 + rng() * 0.35)
    c.lineWidth = 0.8 + near * 1.1
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(x + between(rng, -1.5, 1.5), y - len * 0.6, x + between(rng, -3, 3), y - len)
    c.stroke()
  }

  // Distant flowers: specks of colour scattered over the slope.
  const specks = Math.round((w / 4) * detail)
  for (let i = 0; i < specks; i++) {
    const x = between(rng, 0, w)
    const ry = ridge(x)
    const y = ry + Math.pow(rng(), 1.8) * (h - ry) * 0.7 + 3
    c.fillStyle = rgba(pick(rng, SPECKS), 0.85)
    disc(c, x, y, 0.7 + rng() * 1.3)
  }

  // A thin sunlit lip along the crest.
  c.restore()
  c.strokeStyle = rgba('#e9f7a6', 0.55)
  c.lineWidth = 1.4
  c.beginPath()
  for (let x = -10; x <= w + 10; x += 4) {
    const y = ridge(x) + 1
    if (x === -10) c.moveTo(x, y)
    else c.lineTo(x, y)
  }
  c.stroke()
  return ridge
}

/** A clump of trees standing on a ridge, lit from the upper left. */
export function paintTrees(c: CanvasRenderingContext2D, x: number, groundY: number, h: number, seed: number) {
  const rng = mulberry32(seed)
  c.fillStyle = '#5a4a4a'
  c.fillRect(x - h * 0.025, groundY - h * 0.36, h * 0.05, h * 0.38)
  const blobs = Array.from({ length: 9 }, () => ({
    x: x + between(rng, -0.32, 0.32) * h,
    y: groundY - h * between(rng, 0.42, 0.85),
    r: h * between(rng, 0.16, 0.26),
  })).sort((p, q) => p.y - q.y)
  for (const b of blobs) {
    c.fillStyle = '#457f5c'
    disc(c, b.x, b.y, b.r)
  }
  for (const b of blobs) {
    const g = c.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.35, 0, b.x - b.r * 0.2, b.y - b.r * 0.25, b.r * 0.85)
    g.addColorStop(0, rgba('#a8d27a', 0.8))
    g.addColorStop(0.55, rgba('#6ea35c', 0.65))
    g.addColorStop(1, rgba('#6ea35c', 0))
    c.fillStyle = g
    disc(c, b.x - b.r * 0.15, b.y - b.r * 0.15, b.r * 0.85)
  }
}

/* ---------------- Meadow and flowers ---------------- */

export type Bloom = { petal: string; light: string; dark: string }

export const BLOOMS: Bloom[] = [
  { petal: '#f2545f', light: '#ff9a8f', dark: '#b8283f' },
  { petal: '#f47c9a', light: '#ffbccb', dark: '#c9466c' },
  { petal: '#f9b0c2', light: '#ffe0e8', dark: '#dc7a97' },
  { petal: '#fff1f3', light: '#ffffff', dark: '#e8c3cd' },
  { petal: '#ff6f61', light: '#ffb39c', dark: '#c73b3b' },
]

export function drawBloom(c: CanvasRenderingContext2D, x: number, y: number, r: number, b: Bloom, rng: Rng) {
  const petals = rng() < 0.6 ? 5 : 6
  const rot = rng() * TAU
  c.save()
  c.translate(x, y)
  c.scale(1, 0.74 + rng() * 0.1)
  const layers = r > 12 ? 2 : 1
  for (let layer = 0; layer < layers; layer++) {
    const rr = layer === 0 ? r : r * 0.62
    const off = layer === 0 ? 0 : Math.PI / petals
    for (let i = 0; i < petals; i++) {
      const a = rot + off + (i / petals) * TAU
      c.save()
      c.rotate(a)
      const g = c.createRadialGradient(rr * 0.15, 0, rr * 0.05, rr * 0.45, 0, rr * 0.62)
      g.addColorStop(0, layer === 0 ? b.dark : b.petal)
      g.addColorStop(0.55, b.petal)
      g.addColorStop(1, b.light)
      c.fillStyle = g
      c.beginPath()
      c.ellipse(rr * 0.5, 0, rr * 0.56, rr * 0.42, 0, 0, TAU)
      c.fill()
      if (rr > 10) {
        c.strokeStyle = rgba(b.dark, 0.25)
        c.lineWidth = 0.8
        c.stroke()
      }
      c.restore()
    }
  }
  // Centre: gold stamens around a dark eye.
  c.fillStyle = '#8a2a34'
  disc(c, 0, 0, Math.max(1, r * 0.16))
  if (r > 6) {
    c.fillStyle = '#ffd25a'
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rot
      disc(c, Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, Math.max(0.8, r * 0.05))
    }
  }
  c.restore()
}

function drawBlade(c: CanvasRenderingContext2D, x: number, y: number, len: number, lean: number, width: number, colour: string) {
  c.fillStyle = colour
  c.beginPath()
  c.moveTo(x - width, y)
  c.quadraticCurveTo(x + lean * 0.4, y - len * 0.6, x + lean, y - len)
  c.quadraticCurveTo(x + lean * 0.4 + width * 0.4, y - len * 0.55, x + width, y)
  c.closePath()
  c.fill()
}

function drawLeaf(c: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  const g = c.createLinearGradient(0, -len * 0.2, 0, len * 0.2)
  g.addColorStop(0, '#5fae48')
  g.addColorStop(1, '#2e7a37')
  c.fillStyle = g
  c.beginPath()
  c.ellipse(len * 0.5, 0, len * 0.5, len * 0.17, 0, 0, TAU)
  c.fill()
  c.restore()
}

export function paintMeadow(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  edgeY: number,
  seed: number,
  scale: number,
  /** The lowest line of the meadow that ever comes into view. */
  seen = h,
) {
  const rng = mulberry32(seed)
  const n = noise1D(seed + 11)
  const edge = (x: number) => edgeY + (fbm(n, (x / w) * 5, 3) - 0.5) * h * 0.06
  c.save()
  c.beginPath()
  c.moveTo(-10, h)
  for (let x = -10; x <= w + 10; x += 4) c.lineTo(x, edge(x))
  c.lineTo(w + 10, h)
  c.closePath()
  const g = c.createLinearGradient(0, edgeY, 0, h)
  g.addColorStop(0, '#9bd35a')
  g.addColorStop(0.25, '#69b84a')
  g.addColorStop(1, '#2b7437')
  c.fillStyle = g
  c.fill()
  c.clip()

  // Background texture.
  c.lineCap = 'round'
  const tex = Math.round((w * (h - edgeY)) / 55)
  for (let i = 0; i < tex; i++) {
    const x = between(rng, -5, w + 5)
    const e = edge(x)
    const y = e + Math.pow(rng(), 1.2) * (h - e)
    const near = (y - e) / (h - e)
    const len = (3 + near * 16) * scale
    c.strokeStyle = rgba(pick(rng, GRASS), 0.3 + rng() * 0.4)
    c.lineWidth = (0.8 + near * 1.8) * scale
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(x + between(rng, -2, 2), y - len * 0.6, x + between(rng, -5, 5) * scale, y - len)
    c.stroke()
  }

  // Flowers grow in drifts. Gather everything, then draw far to near.
  type Item = { y: number; draw: () => void }
  const items: Item[] = []
  const drifts = Array.from({ length: Math.round(9 * Math.max(1, w / 1200)) }, () => ({
    x: between(rng, -0.05, 1.05) * w,
    y: between(rng, 0.1, 1.0),
    spread: between(rng, 0.08, 0.2) * w,
    bloom: pick(rng, BLOOMS),
  }))
  const flowerCount = Math.round((w / 1440) * 520)
  for (let i = 0; i < flowerCount; i++) {
    const d = pick(rng, drifts)
    const depth = Math.min(1, Math.max(0, d.y + between(rng, -0.18, 0.18)))
    const x = d.x + (rng() + rng() - 1) * d.spread * (0.4 + depth)
    const e = edge(x)
    const y = e + Math.pow(depth, 1.25) * (seen - e) + 4
    const r = (2.4 + Math.pow(depth, 1.9) * 44) * scale * between(rng, 0.75, 1.25)
    const bloom = rng() < 0.75 ? d.bloom : pick(rng, BLOOMS)
    const seedLocal = rng() * 1e9
    items.push({
      y,
      draw: () => {
        const lr = mulberry32(seedLocal)
        if (r > 9) {
          for (let k = 0; k < 3; k++) drawLeaf(c, x, y + r * 0.35, r * between(lr, 1.1, 1.7), between(lr, -2.6, -0.5))
        }
        drawBloom(c, x, y, r, bloom, lr)
      },
    })
  }
  const blades = Math.round((w / 1440) * 1500)
  for (let i = 0; i < blades; i++) {
    const x = between(rng, -10, w + 10)
    const depth = Math.pow(rng(), 0.8)
    const e = edge(x)
    const y = e + depth * (seen - e) + 6
    const len = (5 + depth * depth * 70) * scale * between(rng, 0.6, 1.3)
    const lean = between(rng, -0.35, 0.55) * len
    const width = (0.8 + depth * 3.2) * scale
    const colour = rgba(pick(rng, GRASS), 0.85)
    items.push({ y, draw: () => drawBlade(c, x, y, len, lean, width, colour) })
  }
  items.sort((a, b) => a.y - b.y)
  for (const it of items) it.draw()

  // Light falls across the top of the meadow.
  const lg = c.createLinearGradient(0, edgeY - 10, 0, edgeY + (h - edgeY) * 0.35)
  lg.addColorStop(0, rgba('#f4ffb0', 0.28))
  lg.addColorStop(1, rgba('#f4ffb0', 0))
  c.fillStyle = lg
  c.fillRect(0, edgeY - 20, w, h)
  c.restore()
}

/* ---------------- A branch of sakura ---------------- */

const SAKURA = ['#ffe3ee', '#ffd0e1', '#fbbad1', '#f7a5c3', '#fff6f9', '#f593b6']

function drawSakura(c: CanvasRenderingContext2D, x: number, y: number, r: number, rng: Rng) {
  const base = pick(rng, SAKURA)
  const rot = rng() * TAU
  c.save()
  c.translate(x, y)
  c.scale(1, between(rng, 0.7, 1))
  for (let i = 0; i < 5; i++) {
    c.save()
    c.rotate(rot + (i / 5) * TAU)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
    g.addColorStop(0, '#e9658f')
    g.addColorStop(0.32, mix(base, '#f08bb0', 0.35))
    g.addColorStop(1, base)
    c.fillStyle = g
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(r * 0.3, -r * 0.6, r * 0.95, -r * 0.55, r, -r * 0.14)
    c.lineTo(r * 0.84, 0)
    c.lineTo(r, r * 0.14)
    c.bezierCurveTo(r * 0.95, r * 0.55, r * 0.3, r * 0.6, 0, 0)
    c.fill()
    c.restore()
  }
  c.strokeStyle = rgba('#d9496f', 0.8)
  c.lineWidth = Math.max(0.5, r * 0.05)
  c.fillStyle = '#ffd86e'
  for (let i = 0; i < 7; i++) {
    const a = rot + (i / 7) * TAU
    const ex = Math.cos(a) * r * 0.42
    const ey = Math.sin(a) * r * 0.42
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(ex, ey)
    c.stroke()
    disc(c, ex, ey, Math.max(0.6, r * 0.06))
  }
  c.restore()
}

export type BranchSpec = {
  x: number
  y: number
  angle: number
  length: number
  width: number
  bloom: number
  seed: number
  /** Blossoms stay between these heights so they frame, not cover. */
  minY: number
  maxY: number
}

export function paintBranch(c: CanvasRenderingContext2D, s: BranchSpec) {
  const rng = mulberry32(s.seed)
  type Seg = { x0: number; y0: number; x1: number; y1: number; w: number }
  const segs: Seg[] = []
  const spots: { x: number; y: number; n: number; r: number }[] = []

  const grow = (x: number, y: number, ang: number, len: number, wid: number, depth: number) => {
    const steps = Math.max(3, Math.ceil(len / 12))
    let cx = x
    let cy = y
    let a = ang
    for (let i = 0; i < steps; i++) {
      a += between(rng, -0.22, 0.22) + 0.012 * Math.cos(a) // gentle droop
      const nx = cx + (Math.cos(a) * len) / steps
      const ny = cy + (Math.sin(a) * len) / steps
      if (ny > s.maxY || ny < s.minY - 30) break
      const w = wid * (1 - (i / steps) * 0.6)
      segs.push({ x0: cx, y0: cy, x1: nx, y1: ny, w })
      if (depth < 3 && i > 0 && rng() < 0.17 - depth * 0.03) {
        // Twigs mostly reach up toward the light.
        const turn = rng() < 0.72 ? -between(rng, 0.4, 0.95) : between(rng, 0.2, 0.55)
        grow(nx, ny, a + turn, len * between(rng, 0.32, 0.55), w * 0.6, depth + 1)
      }
      if (depth >= 1 && rng() < 0.34) spots.push({ x: nx, y: ny, n: 1 + depth, r: s.bloom })
      cx = nx
      cy = ny
    }
    spots.push({ x: cx, y: cy, n: 5, r: s.bloom * 1.05 })
  }
  grow(s.x, s.y, s.angle, s.length, s.width, 0)

  // Bark: a dark plum-brown stroke with a soft lit edge on top.
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const sg of segs) {
    c.strokeStyle = '#3d2a31'
    c.lineWidth = sg.w
    c.beginPath()
    c.moveTo(sg.x0, sg.y0)
    c.lineTo(sg.x1, sg.y1)
    c.stroke()
  }
  for (const sg of segs) {
    if (sg.w < 2.5) continue
    c.strokeStyle = rgba('#8a6266', 0.55)
    c.lineWidth = sg.w * 0.3
    c.beginPath()
    c.moveTo(sg.x0, sg.y0 - sg.w * 0.25)
    c.lineTo(sg.x1, sg.y1 - sg.w * 0.25)
    c.stroke()
  }

  // Blossom clusters, with a few buds.
  for (const sp of spots) {
    for (let i = 0; i < sp.n; i++) {
      const a = rng() * TAU
      const d = Math.sqrt(rng()) * sp.r * 1.6
      const x = sp.x + Math.cos(a) * d
      const y = sp.y + Math.sin(a) * d + sp.r * 0.3
      if (y < s.minY || y > s.maxY) continue
      if (rng() < 0.14) {
        c.fillStyle = '#ee7ea6'
        c.beginPath()
        c.ellipse(x, y, sp.r * 0.28, sp.r * 0.4, a, 0, TAU)
        c.fill()
      } else {
        drawSakura(c, x, y, sp.r * between(rng, 0.7, 1.05), rng)
      }
    }
  }
}

/* ---------------- Sea at golden hour ---------------- */

export function paintSea(c: CanvasRenderingContext2D, w: number, h: number, sunX: number, horizon: number, seed: number) {
  const rng = mulberry32(seed)
  const sea = c.createLinearGradient(0, horizon, 0, h)
  sea.addColorStop(0, '#5f86a6')
  sea.addColorStop(0.18, '#2f5f86')
  sea.addColorStop(1, '#0f2a45')
  c.fillStyle = sea
  c.fillRect(0, horizon, w, h - horizon)

  // Ripples: wider and further apart toward the viewer.
  const rows = 150
  for (let i = 0; i < rows; i++) {
    const t = i / rows
    const y = horizon + Math.pow(t, 1.9) * (h - horizon)
    const near = Math.pow(t, 1.2)
    const count = Math.round(10 + (1 - near) * 30)
    for (let k = 0; k < count; k++) {
      const x = between(rng, -40, w + 40)
      const len = (8 + near * 120) * between(rng, 0.5, 1.4)
      const thick = 0.6 + near * 5
      const glint = Math.exp(-(((x - sunX) / (w * (0.05 + near * 0.12))) ** 2))
      const light = rng() < 0.5
      c.fillStyle = light
        ? rgba(glint > 0.25 ? '#ffe4a6' : '#8fb7d2', glint > 0.25 ? 0.5 + glint * 0.5 : 0.18)
        : rgba('#0c2339', 0.35)
      c.beginPath()
      c.ellipse(x, y, len / 2, thick / 2, 0, 0, TAU)
      c.fill()
    }
  }
  // The sun's path on the water.
  for (let i = 0; i < 420; i++) {
    const t = Math.pow(rng(), 1.6)
    const y = horizon + 2 + t * (h - horizon) * 0.95
    const spread = w * (0.015 + t * 0.12)
    const x = sunX + (rng() + rng() + rng() - 1.5) * spread
    const len = 3 + t * 60 * rng()
    c.fillStyle = rgba(rng() < 0.3 ? '#ffffff' : '#ffd27a', 0.55 + rng() * 0.45)
    c.beginPath()
    c.ellipse(x, y, len / 2, 0.6 + t * 2.4, 0, 0, TAU)
    c.fill()
  }
}
