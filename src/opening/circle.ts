import letters from './letters.json'

/*
  The magic circle of the loading screen, drawn as a plain function of time.

  A radar beam sweeps over the ground and draws the circle. It stands up while its
  rings turn against each other, and the beam finds the red dot. Then the sun in
  the middle opens like a window, and the eye flies through the rings into the site.
  Until the site is ready the circle keeps turning and the beam keeps looking.

  Angles are in degrees, clockwise from the top. Lengths are in units of the
  logo's own drawing, 1000 wide with (0, 0) in its middle; z comes towards the eye.
*/

export const FIELD = '#17306f'
const LIT = '#2c54ad' // the field in the flash when the dot is found
const GRID = '#24428c'
const GOLD = '#ffd34a'
const PALE = '#fffbe6' // gold that has just been lit
const BEAM = '#6fa9f7'
const RED = '#ee4128'

// The story, in seconds of its own: pace() tells it slower than that.
const START = 0.16 // the beam sets off, drawing
const ROUND = 1.06 // it has been round once
const LOCK = 1.62 // and has found the dot on its second round
const WAIT = 1.92 // from here on it turns by itself, until the site is ready
export const LONG = 1.05 // how long the way through takes
export const REST = 2 // a good moment for a still

// While it waits, in degrees a second.
const LOOK = 150 // the beam
const WORD = 10 // the ring with the name
const STAR = 16 // the star, the other way
const GATHER = 0.6 // seconds it takes to get to that speed
const LEAST = 0.5 // seconds it does that for, however early the site is ready
const DART = 0.6 // seconds the beam takes to its last find, once the site is ready
const BEAT = 0.06 // between that and the opening

const EYE = 1500 // how far away the eye is
const NAME = 'ANIME*RADAR*ANIME*RADAR*'
const RISE = { ticks: 75, star: 165, name: 400 } // how far the rings come apart, towards the eye

const TAU = Math.PI * 2
const RAD = Math.PI / 180
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** How far t has come from a to b, from 0 to 1. */
const at = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
const out3 = (x: number) => 1 - (1 - x) ** 3
const out4 = (x: number) => 1 - (1 - x) ** 4
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)
const back = (x: number, s: number) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2 // goes a little too far first

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const blend = (a: string, b: string, t: number) => {
  const to = rgb(b)
  return `rgb(${rgb(a).map((v, i) => Math.round(mix(v, to[i], t)))})`
}

/** How fast the story goes on at t. Drawing the circle and flying through it take their time. */
export const pace = (t: number, open: number) => (t < LOCK ? 0.7 : t < open ? 1 : 0.55)

/** When it opens if the site is ready at t: not before the circle has been seen turning, and not without finding the dot once more. */
export const opensAt = (t: number) => Math.max(t, WAIT + LEAST) + DART + BEAT

/** Seconds it has been turning at full speed while waiting. It gathers way first, and keeps going when it opens. */
const waited = (t: number, open: number) => {
  const x = Math.max(0, Math.min(t, open) - WAIT)
  return (x < GATHER ? x ** 2 / (2 * GATHER) : x - GATHER / 2) + Math.min(1, x / GATHER) * Math.max(0, t - open)
}

/** The last find, right before it opens. */
const foundAt = (open: number) => open - BEAT

/** How far the beam has gone past the dot since the first find. */
const past = (t: number, open: number) => {
  const found = foundAt(open)
  const free = (LOOK + STAR) * waited(Math.min(t, found), open)
  if (t < found - DART) return free
  const goal = 360 * Math.ceil(((LOOK + STAR) * waited(found - DART, open) + 120) / 360) // the next round, if this one is all but over
  return mix(free, goal, at(t, found - DART, found) ** 2.2)
}

const nameTurn = (t: number, open: number) =>
  mix(-84, 0, out3(at(t, 0.1, LOCK))) + WORD * waited(t, open) + 120 * at(t - open, 0, LONG) ** 2.2
const starTurn = (t: number, open: number) =>
  mix(96, 0, out3(at(t, 0.1, LOCK))) - STAR * waited(t, open) - 100 * at(t - open, 0, LONG) ** 2.2
const beamTurn = (t: number, open: number) => {
  if (t < ROUND) return 360 * at(t, START, ROUND) ** 1.18
  if (t < LOCK) return 360 + 360 * back(at(t, ROUND, LOCK), 0.9)
  return 720 + past(t, open) - STAR * waited(t, open)
}

/** Seconds since the beam last went over the dot. */
const sinceFind = (t: number, open: number) => {
  const found = foundAt(open)
  if (t >= found) return t - found
  const rounds = Math.floor(past(t, open) / 360)
  return Math.max(0, t - (rounds ? WAIT + GATHER / 2 + (360 * rounds) / (LOOK + STAR) : LOCK)) // the last sweep gets there sooner
}

/** When the beam first gets to something at this angle on a turning ring. */
const reached = (angle: number, turn: typeof starTurn) => {
  let t = START
  while (t < 1.3 && beamTurn(t, Infinity) < (((angle + turn(t, Infinity)) % 360) + 360) % 360) t += 1 / 480
  return t
}
const nameLit = [...NAME].map((_, i) => reached((i - 5) * 15, nameTurn))
const pointLit = Array.from({ length: 8 }, (_, i) => (i ? reached(i * 45, starTurn) : ROUND))
const tickLit = Array.from({ length: 60 }, (_, i) => reached(i * 6, starTurn))

/** Light that streaks past on the way through: its angle, when it sets off, how long and how wide it is. */
const streaks = Array.from({ length: 34 }, (_, i) => {
  const any = (n: number) => (((Math.sin((i + 1) * n) * 43758.5453) % 1) + 1) % 1
  return [((i + 0.15 + 0.7 * any(12.9898)) / 34) * TAU, 0.62 * any(78.233), 240 + 420 * any(37.719), 2 + 3.6 * any(93.989)]
})

type Points = number[] // x and y in turn
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Draws the moment t on a canvas of w by h. The site shows through the sun from `open` on. */
export function draw(c: Pen, w: number, h: number, t: number, open: number) {
  const S = Math.min(0.68 * h, 0.88 * w) / 1000 // pixels in a unit
  const cx = w / 2
  const cy = h / 2
  const cover = Math.hypot(cx, cy) / S
  const q = t - open

  const find = t < LOCK ? -1 : sinceFind(t, open)
  const first = t < LOCK ? -1 : t >= foundAt(open) ? t - foundAt(open) : t - LOCK // since a find that makes it flash
  const flash = first < 0 ? 0 : (1 - at(first, 0, 0.36)) ** 2
  const fresh = (since: number) => (since < 0 ? 0 : (1 - at(since, 0.04, 0.42)) ** 2)
  const ink = (since = -1) => blend(GOLD, PALE, Math.max(flash, fresh(since)))

  // How large it is: a breath in, then past the corners of the screen.
  const fly = at(q, 0.15, LONG)
  const breath = 1 - 0.0375 * (1 - Math.cos(Math.PI * at(q, 0, 0.17)))
  const way = 0.5 * fly ** 1.4 + 0.5 * fly * fly * (3 - 2 * fly) // even, and softer towards the end
  const through = Math.exp(mix(Math.log(breath), Math.log((cover / 66) * 1.06), way))
  const jolt = first < 0 ? 1 : 1 + 0.05 * (1 - out4(at(first, 0, 0.32)))
  const nearer = mix(Math.min(1.5, (0.87 * w) / (964 * S)), 1, inOut(at(t, 0.5, 1.58)))
  const k = through * jolt * nearer

  const tilt = mix(58, 0, inOut(at(t, 0.6, 1.54))) * RAD
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  const up = 78 * sin * k * S
  const apart = out3(at(q, 0.02, 0.5)) + 0.3 * Math.sin(Math.PI * at(t, 0.55, LOCK)) ** 1.5
  const name = nameTurn(t, open)
  const star = starTurn(t, open)
  const beam = beamTurn(t, open)
  const drawn = Math.min(360, beam)

  // Out of the circle's own space, onto the screen.
  const sizeAt = (y: number, z: number) => (EYE / (EYE / k - Math.min(y * sin + z * cos, EYE / k - 70))) * S
  const put = (x: number, y: number, z: number): Points => {
    const s = sizeAt(y, z)
    return [cx + x * s, cy - up + (y * cos - z * sin) * s]
  }
  const passed = (z: number) => EYE / k - z < 95 // behind the eye
  const spot = (r: number, a: number) => [r * Math.sin(a * RAD), -r * Math.cos(a * RAD)]
  const arc = (r: number, z: number, from = 0, to = 360) => {
    const n = Math.max(3, Math.ceil(((to - from) / 360) * (r > 300 ? 168 : r > 60 ? 96 : 32)))
    const points: Points = []
    for (let i = 0; i <= n; i++) {
      const [x, y] = spot(1, from + ((to - from) * i) / n)
      const far = r > 490 && y * sin > 0.001 ? Math.min(r, (EYE / k - 110) / (y * sin)) : r // the ground ends at the eye
      points.push(...put(x * far, y * far, z))
    }
    return points
  }
  const band = (inner: number, outer: number, z: number, from = 0, to = 360) => {
    if (to - from >= 360) return [arc(outer, z), arc(inner, z)]
    const a = arc(outer, z, from, to)
    const b = arc(inner, z, from, to)
    for (let i = b.length - 2; i >= 0; i -= 2) a.push(b[i], b[i + 1])
    return [a]
  }
  /** A shape of its own, turned by a and as large as s, at x and y. */
  const place = (points: Points, x: number, y: number, a: number, s: number, z: number) => {
    const C = Math.cos(a * RAD) * s
    const N = Math.sin(a * RAD) * s
    const placed: Points = []
    for (let i = 0; i < points.length; i += 2)
      placed.push(...put(x + points[i] * C - points[i + 1] * N, y + points[i] * N + points[i + 1] * C, z))
    return placed
  }
  const fill = (colour: string | CanvasGradient, shapes: Points[], alpha = 1) => {
    c.globalAlpha = alpha
    c.fillStyle = colour
    c.beginPath()
    for (const points of shapes) {
      for (let i = 0; i < points.length; i += 2) c[i ? 'lineTo' : 'moveTo'](points[i], points[i + 1])
      c.closePath()
    }
    c.fill('evenodd')
  }

  // The field, with the window in it.
  const hole = q > 0.1 ? 66 * back(at(q, 0.1, 0.42), 1.2) : 0
  c.clearRect(0, 0, w, h)
  c.globalAlpha = 1
  c.fillStyle = blend(FIELD, LIT, 0.75 * flash)
  c.beginPath()
  c.rect(0, 0, w, h)
  if (hole) {
    c.moveTo(cx + hole * k * S, cy)
    c.arc(cx, cy, hole * k * S, 0, TAU, true)
  }
  c.fill('evenodd')

  // The ground: faint rings, and a wave over them at the start and at every flash.
  for (const r of [640, 850, 1130, 1500, 2000, 2660, 3540, 4700, 6300]) {
    const g = out3(at(t, r / 9000, 0.5 + r / 9000))
    if (g && r * Math.max(k, 1) < 9000) fill(GRID, band(r - 1.7 - r / 900, r + 1.7 + r / 900, 0, 0, 360 * g))
  }
  for (const since of [t - 0.02, first]) {
    const g = at(since, 0, 0.95)
    const r = mix(86, 1320, out3(g))
    if (g > 0 && g < 1) fill(BEAM, band(r - 9 * (1 - g) - 1, r, 0), 0.62 * (1 - g) ** 1.3)
  }

  // The beam, in hard steps, and much fainter on the ground outside.
  const shine = t < START ? 0 : 1 - at(q, 0.02, 0.2)
  if (shine)
    [0.72, 0.42, 0.18].forEach((strong, i) => {
      const to = beam - 15 * i
      const from = Math.max(0, to - 15)
      if (to <= 0) return
      fill(BEAM, band(87, 384, 0, from, to), shine * strong)
      fill(BEAM, band(483, 12000, 0, from, to), shine * strong * 0.28)
    })

  const rush = at(q, 0.2, 0.98)
  if (rush > 0 && rush < 1)
    for (const [a, start, long, wide] of streaks) {
      const g = (rush - start) / (1 - start)
      if (g <= 0) continue
      const near = Math.max(hole * k + 40 * k ** 0.5, mix(110, cover * 1.25, g ** 2.4)) * S
      const far = near + long * (0.15 + 1.5 * g) * S
      const e = wide * (0.5 + 1.8 * g) * S
      const C = Math.cos(a)
      const N = Math.sin(a)
      const tail = [cx + C * near, cy + N * near]
      fill(BEAM, [[...tail, cx + C * far - N * e, cy + N * far + C * e, cx + C * far + N * e, cy + N * far - C * e]], 0.5 * Math.min(1, g * 5))
    }

  // The sun, which becomes the frame of the window, and its ring.
  const sun = mix(56 * back(at(t, 0, 0.36), 2.4), 81, out3(at(q, 0, 0.2)))
  const halo = at(t, 0.05, 0.42)
  if (hole) fill(ink(), [arc(hole + mix(Math.max(5.5, sun - hole), 3, out3(at(q, 0.1, 0.4))), 0), arc(hole, 0)])
  else if (sun > 0) fill(blend(GOLD, PALE, Math.max(flash, at(q, 0, 0.12))), [arc(sun, 0)])
  if (halo) fill(ink(), band(mix(76, 77, at(q, 0.1, 0.4)), mix(86, 79.5, at(q, 0.1, 0.6)), 0, 0, 360 * inOut(halo)))

  // The scale.
  const zTicks = RISE.ticks * apart
  if (!passed(zTicks)) {
    fill(ink(), band(231, 238, zTicks, 0, drawn))
    const ticks = tickLit.flatMap((lit, i) => {
      const g = at(t, lit, lit + 0.2)
      if (!g) return []
      const long = (i % 5 ? 13 : 26) * back(g, 2)
      const a = i * 6 + star
      const [x, y] = spot(237, a)
      return [place([-2.1, 0, -2.1, -long, 2.1, -long, 2.1, 0], x, y, a, 1, zTicks)]
    })
    fill(ink(), ticks)
  }

  // The star. Every point sends a line to the third one after it.
  const zStar = RISE.star * apart
  if (!passed(zStar)) {
    const points = pointLit.map((lit, i) => ({ lit, x: spot(346, i * 45 + star)[0], y: spot(346, i * 45 + star)[1] }))
    points.forEach(({ lit, x, y }, i) => {
      const g = out3(at(t, lit, lit + 0.36))
      if (!g) return
      const to = points[(i + 3) % 8]
      const long = Math.hypot(to.x - x, to.y - y)
      const ex = (to.x - x) / long
      const ey = (to.y - y) / long
      const end = mix(33, long - 33, g)
      const corner = (d: number, side: number) => put(x + ex * d - ey * side, y + ey * d + ex * side, zStar)
      fill(ink(t - lit), [[...corner(33, -5), ...corner(end, -5), ...corner(end, 5), ...corner(33, 5)]])
    })

    // Light shoots up out of a point when the beam finds it, then closes to a thread and is gone.
    if (sin > 0.05)
      points.forEach(({ lit, x, y }) => {
        const g = at(t, lit + 0.03, lit + 0.6)
        if (!g || g === 1) return
        const [ax, ay] = put(x, y, zStar)
        const top = zStar + 420 * out4(at(g, 0, 0.8)) + 1
        const [bx, by] = put(x, y, top)
        const long = Math.hypot(bx - ax, by - ay) || 1
        const ex = (bx - ax) / long
        const ey = (by - ay) / long
        const foot = 19 * (1 - inOut(at(g, 0.3, 1))) * sizeAt(y, zStar)
        const head = (foot / sizeAt(y, zStar)) * sizeAt(y, top) * 0.86
        const column: Points = []
        for (let a = 0; a <= 180; a += 10) {
          const side = Math.cos(a * RAD) * foot
          const below = -Math.sin(a * RAD) * foot * cos
          column.push(ax - ey * side + ex * below, ay + ex * side + ey * below)
        }
        column.push(bx + ey * head, by - ex * head, bx - ey * head, by + ex * head)
        const light = c.createLinearGradient(ax, ay, bx, by)
        light.addColorStop(0, 'rgba(214, 231, 255, 0.95)')
        light.addColorStop(0.35, 'rgba(111, 169, 247, 0.62)')
        light.addColorStop(1, 'rgba(111, 169, 247, 0)')
        fill(light, [column], 1 - g ** 3)
      })

    points.forEach(({ lit, x, y }, i) => {
      const g = at(t, lit, lit + 0.3)
      if (!g) return
      const disc = (r: number) => {
        const edge: Points = []
        for (let a = 0; a < 360; a += 10) edge.push(...put(x + r * Math.cos(a * RAD), y + r * Math.sin(a * RAD), zStar))
        return edge
      }
      if (i || find < 0) return fill(ink(t - lit), [disc(24 * back(g, 2.6)), disc(15 * back(g, 2.6))])
      // The dot the beam was looking for.
      const wave = at(find, 0, 0.7)
      const r = mix(31, 128, out3(wave))
      if (wave < 1) fill(RED, [disc(r), disc(r - 11 * (1 - wave) - 0.5)], 1 - wave)
      fill(RED, [disc(31 * mix(t < WAIT ? 0.5 : 0.8, 1, back(at(find, 0, 0.3), 3.2)))])
    })
  }

  // The two rings with the name between them.
  const zName = RISE.name * apart
  if (!passed(zName)) {
    fill(ink(), band(469, 482, zName, 0, drawn))
    fill(ink(), band(384, 392, zName, 0, drawn))
    nameLit.forEach((lit, i) => {
      const g = at(t, lit, lit + 0.3)
      if (!g) return
      const a = (i - 5) * 15 + name
      const [x, y] = spot(430.5, a)
      const letter = NAME[i] === '*' ? [[0, -12.7, 12.7, 0, 0, 12.7, -12.7, 0]] : letters[NAME[i] as keyof typeof letters]
      const z = zName + 70 * (1 - out3(g)) // it lands on the ring
      fill(ink(t - lit), letter.map((points) => place(points, x, y, a, back(g, 2.8), z)))
    })
  }
  c.globalAlpha = 1
}
