import { Landscape, mixAll, type Box, type Shot } from './Landscape'
import { Program } from './gl'
import painting from './painting.json'
import { FLY_FRAG, FLY_VERT, PETAL_FRAG, PETAL_VERT } from './shaders'
import { dollyAt, isNarrow, lightAt, smooth, viewAt } from './view'

/*
  The view behind the page: the painting as the camera sees it, a few dozen
  petals, and fireflies once the sun is down. Resolution drops by itself if a
  device can't keep up. The petals have a canvas of their own, so they can fall
  in front of the words.
*/

const PETALS = 46 // uSeeds in the petals' shader has room for as many
const WALK = 3.5 // screens of scrolling from noon to dusk
const MAX_PIXELS = 2_600_000
const QUALITY = [1, 0.8, 0.64, 0.5]

const CROSSING = 70 // seconds a cloud takes across the screen
const THIN = 0.76 // how much of a cloud goes behind the headline
const THIN_LATE = 0.45 // and behind the questions, where the dusk has darkened it already

const RISE = 520 // painting pixels the camera looks up on the way down the page, into the first stars
const LIFT = 0.45 // how much of that it does while the questions leave
const REST = 30 // milliseconds between two frames down there while nothing but the air moves

export class Scene {
  private gl: WebGL2RenderingContext
  private air: WebGL2RenderingContext // only for the petals
  private land: Landscape
  private petals: Program
  private flies: Program
  private scatter = Array.from({ length: PETALS * 4 }, Math.random)
  private seeds: WebGLVertexArrayObject
  private seedBuffer: WebGLBuffer
  private narrow = false
  private size = { w: 1, h: 1 } // CSS pixels
  /** Canvas pixels per CSS pixel. */
  density = 1
  private words: Box[] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]
  private page = { gone: 0, below: 0, y: 0 }
  private drawnY = -1
  private owed = 0
  private risen = 0
  private progress = 0
  private light = 0
  private waiting = true
  private quality = 0
  private pace = 16
  private steady = 0
  private paceAtFull = 0
  private settled = false
  private drift = 0 // painting pixels the near clouds have come
  private wind = 0
  private blow = 0
  private drop = 0
  private rush = 0
  private lastProgress: number | null = null
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 }
  private gone = false
  private canvas: HTMLCanvasElement
  private front: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, front: HTMLCanvasElement, onLost: () => void) {
    this.canvas = canvas
    this.front = front
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false })
    const air = front.getContext('webgl2', { antialias: false, depth: false, stencil: false })
    if (!gl || !air) throw new Error('WebGL 2 is not available')
    this.gl = gl
    this.air = air
    canvas.addEventListener('webglcontextlost', () => {
      this.gone = true
      onLost()
    })
    this.land = new Landscape(gl)
    this.petals = new Program(air, PETAL_VERT, PETAL_FRAG)
    this.flies = new Program(gl, FLY_VERT, FLY_FRAG)
    air.enable(air.BLEND)
    air.blendFunc(air.ONE, air.ONE_MINUS_SRC_ALPHA)

    this.seeds = gl.createVertexArray()
    this.seedBuffer = gl.createBuffer()
    gl.bindVertexArray(this.seeds)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: 64 * 4 }, Math.random), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
    gl.vertexAttribDivisor(0, 1)
    gl.bindVertexArray(null)
    gl.disable(gl.DEPTH_TEST)
    this.resize()
  }

  /** Fetches the pictures for where the page is now. Resolves to true once the scene can be drawn. */
  async load() {
    this.narrow = isNarrow(this.size.w, this.size.h)
    const first = Math.round(lightAt(this.progress))
    const rest = [0, 1, 2].filter((n) => n !== first).sort((a, b) => Math.abs(a - first) - Math.abs(b - first)) // nearest light first
    const [ready] = await Promise.all([
      this.land.load(this.narrow, [first, ...rest]),
      ...[this.land.program, this.petals, this.flies].map((p) => p.built()),
    ])
    if (!ready || this.gone) return false
    this.petals.use()
    this.petals.vec4s('uSeeds', this.scatter)
    this.light = first
    this.waiting = true
    return true
  }

  /** A phone turned on its side sees more of the painting than was fetched for it. */
  get outgrown() {
    return this.narrow && !isNarrow(this.size.w, this.size.h)
  }

  setProgress(t: number) {
    this.progress = t
  }

  /** Below the questions: how far they have left the screen, how far down the rest of the page it is (both 0 to 1), and the scroll position. */
  setPage(gone: number, below: number, y: number) {
    this.page = { gone, below, y }
  }

  /** Where the headline and the questions are. Clouds thin out behind them so they stay easy to read. */
  setWords(headline: Box, questions: Box) {
    this.words = [headline, questions]
  }

  /** x and y from -1 to 1 across the stage. */
  lookAt(x: number, y: number) {
    this.pointer.tx = x
    this.pointer.ty = y
  }

  resize() {
    const w = this.canvas.clientWidth || 1
    const h = this.canvas.clientHeight || 1
    this.size = { w, h }
    this.density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h))) * QUALITY[this.quality]
    for (const c of [this.canvas, this.front]) {
      const cw = Math.max(1, Math.round(w * this.density))
      const ch = Math.max(1, Math.round(h * this.density))
      if (c.width === cw && c.height === ch) continue
      c.width = cw
      c.height = ch
      this.drawnY = -1 // a new size leaves the canvas empty
    }
  }

  /** time is in seconds, dt the time since the last call in milliseconds. Returns what it shows, or null if this frame can be left out. */
  frame(time: number, dt: number): Shot | null {
    if (this.gone) return null
    this.watchPace(dt)
    const { gl, pointer, page } = this
    const { w, h } = this.size
    this.owed += dt
    const looking = Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.004
    if (page.gone === 1 && page.y === this.drawnY && !looking && this.owed < REST) return null
    const s = Math.min(this.owed, 60) / 1000
    const t = this.progress

    // Follow the light, and ease into it if its pictures arrived late.
    const want = lightAt(t)
    const have = this.land.loaded
    if (!have.length) return null
    let target = Math.min(Math.max(want, have[0]), have[have.length - 1])
    if (!have.includes(Math.floor(target)) || !have.includes(Math.ceil(target))) target = have[0]
    if (target !== want) this.waiting = true
    if (this.waiting) {
      this.light += Math.min(Math.max(target - this.light, -s * 1.4), s * 1.4)
      if (target === want && Math.abs(target - this.light) < 0.002) this.waiting = false
    } else this.light = want
    const evening = Math.max(0, this.light - 1)

    const view = viewAt(t, w, h)
    const start = viewAt(0, w, h)

    // Scrolling fast stirs up the air.
    const speed = (Math.abs(t - (this.lastProgress ?? t)) * WALK * h) / Math.max(this.owed, 8)
    this.rush += (Math.min(speed, 5) * 60 - this.rush) * Math.min(1, s * 4)
    this.lastProgress = t
    this.drift += (s * view.w) / CROSSING
    this.wind += s * (120 + this.rush * 0.6)
    this.blow += s * (24 + this.rush)
    this.drop += s * (30 + this.rush * 0.1)
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, s * 3)
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, s * 3)
    this.risen += (LIFT * smooth(0, 1, page.gone) + (1 - LIFT) * page.below - this.risen) * Math.min(1, s * 6)
    view.y -= this.risen * RISE
    this.owed = 0
    this.drawnY = page.y

    // On an upright phone the questions stand on a darker shade, so there the clouds can stay as they are.
    const late = t > 0.5
    const thin = late ? (this.narrow ? 0 : THIN_LATE * smooth(0.72, 0.85, t) * (1 - page.gone)) : THIN * (1 - smooth(0.12, 0.25, t))
    const shot: Shot = {
      time,
      light: this.light,
      stars: evening,
      view,
      dolly: dollyAt(t),
      drift: this.drift,
      wind: this.wind,
      pointer: { x: pointer.x, y: pointer.y },
      words: this.words[late ? 1 : 0],
      thin,
      screen: { w, h },
    }
    this.land.paint(shot, this.canvas.width, this.canvas.height)

    // Petals, then fireflies after sunset.
    const unit = Math.min(1.25, Math.max(0.85, h / 860))
    if (page.gone < 1) {
      const { air, petals } = this
      const { m, A, B } = this.land.between(this.light)
      air.viewport(0, 0, this.front.width, this.front.height)
      air.clear(air.COLOR_BUFFER_BIT)
      petals.set('uSize', w, h)
      petals.set('uTime', time)
      petals.set('uBlow', this.blow)
      petals.set('uDrop', this.drop)
      petals.set('uShift', ((view.y - start.y) / view.h) * h * 0.8)
      petals.set('uUnit', unit)
      petals.set('uLight', ...mixAll(A.petal, B.petal, m))
      petals.set('uFade', Math.max(0, (t - 0.88) / 0.12))
      air.drawArraysInstanced(air.TRIANGLE_STRIP, 0, 4, this.narrow ? 26 : PETALS)
    }
    if (evening > 0.02) {
      const { flies } = this
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(this.seeds)
      flies.use()
      flies.set('uSize', w, h)
      flies.set('uTime', time)
      flies.set('uHorizon', ((painting.horizon - view.y) / view.h) * h)
      flies.set('uUnit', unit)
      flies.set('uFade', evening)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.narrow ? 22 : 40)
      gl.bindVertexArray(null)
    }
    return shot
  }

  /** Lowers the resolution while frames keep arriving late, unless that turns out not to help. */
  private watchPace(dt: number) {
    if (this.settled || dt <= 0 || dt > 250) return // the tab was asleep
    this.pace += (dt - this.pace) * 0.06
    if (++this.steady < 70 || this.pace <= 23) return
    this.steady = 0
    if (this.quality === 0) this.paceAtFull = this.pace
    if (this.quality < QUALITY.length - 1) this.quality++
    else {
      this.settled = true
      if (this.pace < this.paceAtFull * 0.85) return
      this.quality = 0 // no faster than at full size, so something else sets the pace, like a phone saving power
    }
    this.resize()
  }

  dispose() {
    this.gone = true
    this.land.dispose()
    this.gl.deleteBuffer(this.seedBuffer)
    this.gl.deleteVertexArray(this.seeds)
    this.petals.dispose()
    this.flies.dispose()
  }
}
