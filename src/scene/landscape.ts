import {
  DAY_LIGHT,
  SUNSET_LIGHT,
  paintBranch,
  paintCloud,
  paintHill,
  paintMeadow,
  paintMist,
  paintRange,
  paintSea,
  paintTrees,
  sizeCanvas,
  type CloudLight,
  type CloudSpec,
} from './paint'

/*
  The hero is a stack of painted layers. Each sits at a starting depth
  (top, as a fraction of the viewport height) and rises by endY as the
  camera comes down out of the sky. Nearer layers travel further.
*/

export const GEO = {
  clouds: { top: 0, height: 1, endY: -0.08 },
  mountains: { top: 0.55, height: 0.92, endY: -0.22 },
  hills: { top: 0.9, height: 0.78, endY: -0.4 },
  meadow: { top: 1.18, height: 0.47, endY: -0.56 },
  branch: { top: 0, height: 0.5 },
} as const

export type LayerKey = 'cloudsDay' | 'cloudsSunset' | 'mountains' | 'hills' | 'meadow' | 'branch'

function cloudsFor(W: number, H: number, portrait: boolean): CloudSpec[] {
  if (portrait) {
    return [
      { x: 0.5 * W, base: 0.8 * H, w: 1.5 * W, h: 0.07 * H, seed: 3, towers: bank() },
      // On a phone the copy fills the sky, so the big cloud rises from the
      // lower right, below the text, and only part of it is in frame.
      { x: 1.02 * W, base: 0.9 * H, w: 1.05 * W, h: 0.3 * H, seed: 11, towers: [
        { t: 0.25, h: 0.5, s: 0.1 }, { t: 0.48, h: 1, s: 0.12 }, { t: 0.7, h: 0.68, s: 0.1 },
      ] },
      { x: 0.1 * W, base: 0.9 * H, w: 0.7 * W, h: 0.07 * H, seed: 23, towers: [
        { t: 0.35, h: 0.8, s: 0.16 }, { t: 0.7, h: 1, s: 0.14 },
      ] },
    ]
  }
  return [
    { x: 0.5 * W, base: 0.8 * H, w: 1.2 * W, h: 0.075 * H, seed: 3, towers: bank() },
    { x: 0.75 * W, base: 0.84 * H, w: 0.5 * W, h: 0.64 * H, seed: 11, towers: [
      { t: 0.22, h: 0.42, s: 0.11 }, { t: 0.46, h: 1, s: 0.12 }, { t: 0.66, h: 0.74, s: 0.1 }, { t: 0.86, h: 0.36, s: 0.08 },
    ] },
    { x: 0.22 * W, base: 0.87 * H, w: 0.46 * W, h: 0.17 * H, seed: 23, towers: [
      { t: 0.3, h: 0.85, s: 0.15 }, { t: 0.64, h: 1, s: 0.14 },
    ] },
    { x: 0.94 * W, base: 0.19 * H, w: 0.13 * W, h: 0.045 * H, seed: 41, towers: [
      { t: 0.4, h: 1, s: 0.2 }, { t: 0.72, h: 0.7, s: 0.14 },
    ] },
  ]
}

function bank() {
  return [0.06, 0.17, 0.3, 0.42, 0.55, 0.67, 0.79, 0.91].map((t, i) => ({
    t,
    h: [0.6, 0.95, 0.5, 0.8, 0.65, 1, 0.55, 0.75][i],
    s: 0.045,
  }))
}

export function paintLandscape(cv: Record<LayerKey, HTMLCanvasElement>, W: number, H: number) {
  const portrait = H > W * 1.05
  const s = Math.max(W, H * 1.2) / 1440
  const detail = W < 700 ? 0.6 : 1

  // Sky: the same clouds under two lights, cross-faded as the day turns.
  const clouds = cloudsFor(W, H, portrait)
  const day = sizeCanvas(cv.cloudsDay, W, H * GEO.clouds.height, 1.5)
  for (const spec of clouds) paintCloud(day, spec, DAY_LIGHT)
  const sunset = sizeCanvas(cv.cloudsSunset, W, H * GEO.clouds.height, 1.5)
  for (const spec of clouds) paintCloud(sunset, spec, SUNSET_LIGHT)

  // Mountains: three ranges, lighter and bluer with distance.
  const mT = GEO.mountains.top * H
  const mH = GEO.mountains.height * H
  const m = sizeCanvas(cv.mountains, W, mH, 1.5)
  paintRange(m, {
    w: W, baseY: 0.8 * H - mT, amp: 0.17 * H, freq: portrait ? 1.1 : 1.7, seed: 7,
    top: '#8eb4e2', bottom: '#b9d3ef', lit: '#e6f1fc', floor: mH,
  })
  paintMist(m, W, 0.8 * H - mT, 0.03 * H, '#eef6fc', 0.16)
  paintRange(m, {
    w: W, baseY: 0.87 * H - mT, amp: 0.1 * H, freq: portrait ? 1.6 : 2.6, seed: 19,
    top: '#5c97cc', bottom: '#4a85b7', lit: '#a5cff0', floor: mH,
  })
  paintMist(m, W, 0.87 * H - mT, 0.025 * H, '#dceaf6', 0.14)
  paintRange(m, {
    w: W, baseY: 0.93 * H - mT, amp: 0.05 * H, freq: portrait ? 2.6 : 4.6, seed: 31,
    top: '#59a38e', bottom: '#3d8a6b', lit: '#a6dcbc', floor: mH, sharp: 1.1,
  })

  // Hills: two rolling folds of spring grass.
  const hT = GEO.hills.top * H
  const hH = GEO.hills.height * H
  const hc = sizeCanvas(cv.hills, W, hH, 1.5)
  const far = paintHill(hc, W, hH, {
    base: 1.03 * H - hT, amp: 0.05 * H, freq: 0.8, phase: 1.1, top: '#c2e46f', bottom: '#80c04c', seed: 41,
  }, detail)
  // A few trees on the far crest give the hills their scale.
  const treeH = Math.max(22, 0.042 * H)
  for (const [fx, seed] of portrait ? [[0.2, 61], [0.74, 67]] : [[0.16, 61], [0.205, 63], [0.82, 67]]) {
    const x = fx * W
    paintTrees(hc, x, far(x) + treeH * 0.08, treeH, seed)
  }
  paintHill(hc, W, hH, {
    base: 1.11 * H - hT, amp: 0.06 * H, freq: 0.55, phase: 3.9, top: '#9fd259', bottom: '#4e9b3f', seed: 53,
  }, detail)

  // The meadow in front: flowers in drifts, grass between them.
  const mdT = GEO.meadow.top * H
  const mdH = GEO.meadow.height * H
  const md = sizeCanvas(cv.meadow, W, mdH, 2)
  // At the end of the scroll the screen's bottom edge sits this far down the meadow.
  const seen = H * (1 - GEO.meadow.top - GEO.meadow.endY)
  paintMeadow(md, W, mdH, 1.3 * H - mdT, 71, Math.max(0.7, s), seen)

  // The branch that frames the top-left corner.
  const bH = GEO.branch.height * H
  const b = sizeCanvas(cv.branch, W, bH, 2)
  paintBranch(b, {
    x: -24,
    minY: (portrait ? 0.11 : 0.085) * H,
    maxY: (portrait ? 0.27 : 0.31) * H,
    y: (portrait ? 0.17 : 0.16) * H,
    angle: portrait ? 0.06 : 0.08,
    length: portrait ? 0.7 * W : Math.min(0.36 * W, 600),
    width: Math.max(9, 16 * s),
    bloom: Math.max(7, 9.5 * s),
    seed: portrait ? 9 : 5,
  })
}

/*
  The sea just after sunset, behind the moments player. The sky is darkest
  at the top, where the player's white type sits; the sun sits on the
  horizon below it and lays a path of light across the water.
*/
export function paintSeaScene(cv: HTMLCanvasElement, W: number, H: number) {
  const c = sizeCanvas(cv, W, H, 2)
  const portrait = H > W
  const horizon = H * (portrait ? 0.66 : 0.64)
  const sunX = W * 0.5

  const sky = c.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#3f3561')
  sky.addColorStop(0.34, '#7a5683')
  sky.addColorStop(0.62, '#c9788a')
  sky.addColorStop(0.84, '#f2a67f')
  sky.addColorStop(1, '#ffd9a3')
  c.fillStyle = sky
  c.fillRect(0, 0, W, horizon + 1)

  const reach = Math.max(W, H) * 0.62
  const glow = c.createRadialGradient(sunX, horizon, 0, sunX, horizon, reach)
  glow.addColorStop(0, 'rgba(255,248,226,0.95)')
  glow.addColorStop(0.06, 'rgba(255,230,180,0.8)')
  glow.addColorStop(0.25, 'rgba(255,190,140,0.35)')
  glow.addColorStop(1, 'rgba(255,170,140,0)')
  c.fillStyle = glow
  c.fillRect(0, 0, W, horizon + 1)

  // Long strata of cloud, lit from underneath by the sun below the horizon.
  const strata: CloudLight = { shade: '#7b5f86', lit: '#f6a78f', hi: '#ffd9a0', under: '#ff9c7a', dir: [0.15, 0.99], relief: 0.35 }
  const flat = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ t: (i + 0.5) / n, h: 0.55 + ((i * 37) % 10) / 22, s: 0.5 / n }))
  const specs: CloudSpec[] = portrait
    ? [
        { x: 0.15 * W, base: 0.2 * H, w: 0.9 * W, h: 0.035 * H, seed: 5, towers: flat(6) },
        { x: 0.92 * W, base: 0.42 * H, w: 0.8 * W, h: 0.03 * H, seed: 8, towers: flat(5) },
      ]
    : [
        { x: 0.13 * W, base: 0.24 * H, w: 0.42 * W, h: 0.06 * H, seed: 5, towers: flat(7) },
        { x: 0.9 * W, base: 0.17 * H, w: 0.38 * W, h: 0.05 * H, seed: 8, towers: flat(6) },
        { x: 0.22 * W, base: 0.5 * H, w: 0.5 * W, h: 0.035 * H, seed: 13, towers: flat(8) },
        { x: 0.86 * W, base: 0.54 * H, w: 0.42 * W, h: 0.03 * H, seed: 17, towers: flat(7) },
      ]
  for (const s of specs) paintCloud(c, s, strata)

  // The sun, half under the sea line.
  c.fillStyle = '#fffaf0'
  c.beginPath()
  c.arc(sunX, horizon + 2, Math.max(W, H) * 0.022, Math.PI, 0)
  c.fill()

  paintSea(c, W, H, sunX, horizon, 29)
}
