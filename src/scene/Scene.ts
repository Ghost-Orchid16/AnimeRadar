import { Landscape, mixAll, type Box, type Shot } from './Landscape'
import { Program } from './gl'
import painting from './painting.json'
import { FLY_FRAG, FLY_VERT, PETAL_FRAG, PETAL_VERT } from './shaders'
import { dollyAt, isNarrow, lightAt, smooth, viewAt } from './view'

/*
  The view behind the page: the painting as the camera sees it, a few dozen
  petals, and fireflies once the sun is down. The petals have a canvas of their
  own, so they can fall in front of the words.

  A device that can't keep up paints it in parts, one strip of the next picture in
  each frame, so whatever stands still is always at its sharpest. Only while the
  camera moves, when that would come too late, it paints a coarser picture at once.
*/

const PETALS = 46 // uSeeds in the petals' shader has room for as many
const WALK = 3.5 // screens of scrolling from noon to dusk

const WATCH = 700 // milliseconds it takes to judge the pace
const LATE = 23 // milliseconds between two frames
const SAVING = 40 // the same on a device that saves power and shows only 30 frames a second
const PARTS = 6 // the most a picture is painted in
const FAST = 0.02 // painting pixels per millisecond the camera moves

const CROSSING = 70 // seconds a cloud takes across the screen
const THIN = 0.76 // how much of a cloud goes behind the headline
const THIN_LATE = 0.45 // and behind the questions, where the dusk has darkened it already

const RISE = 520 // painting pixels the camera looks up on the way down the page, into the first stars
const LIFT = 0.45 // how much of that it does while the questions leave
const REST = 30 // milliseconds between two frames down there while nothing but the air moves

/** A computer with a large screen gets everything in 4K. */
const isBig = () =>
  window.matchMedia('(hover: hover) and (pointer: fine)').matches && Math.max(window.innerWidth, screen.width) * window.devicePixelRatio > 1400

export class Scene {
  private gl: WebGL2RenderingContext
  private air: WebGL2RenderingContext // only for the petals
  private land: Landscape
  private sheet: { pixels: WebGLRenderbuffer; frame: WebGLFramebuffer; w: number; h: number } // what the strips are painted on
  private petals: Program
  private flies: Program
  private scatter = Array.from({ length: PETALS * 4 }, Math.random)
  private seeds: WebGLVertexArrayObject
  private seedBuffer: WebGLBuffer
  private narrow = false
  private in4K = isBig()
  private size = { w: 1, h: 1 } // CSS pixels
  /** Canvas pixels per CSS pixel. */
  density = 1
  /** How many frames a picture takes: more on a device that can't keep up. */
  parts = 1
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
  private fresh = true // nothing has been painted with these pictures yet
  private next: Shot | null = null // the picture it is painting strips of
  private row = 0 // of its next strip
  private frames = 0
  private spent = 0
  private longest = 0
  private late = LATE
  private paceInOne = Infinity // to compare with, while it tries more parts
  private onTime = 0
  private patience = 3
  private drift = 0 // painting pixels the near clouds have come
  private wind = 0
  private blow = 0
  private drop = 0
  private rush = 0
  private lastProgress: number | null = null
  private lastY = 0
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
    this.land = new Landscape(gl, this.in4K)
    this.sheet = { pixels: gl.createRenderbuffer(), frame: gl.createFramebuffer(), w: 0, h: 0 }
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
    this.waiting = this.fresh = true
    this.next = null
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
    // Both canvases have this size, but the landscape itself may be on the move. clientWidth is rounded, which can make them a pixel too large and a little blurred.
    const box = this.front.getBoundingClientRect()
    const w = box.width || 1
    const h = box.height || 1
    this.size = { w, h }
    const [most, pixels] = this.in4K ? [3, 3840 * 2160] : [2, 2_600_000]
    this.density = Math.min(window.devicePixelRatio || 1, most, Math.sqrt(pixels / (w * h)))
    for (const c of [this.canvas, this.front]) {
      const cw = Math.max(1, Math.round(w * this.density))
      const ch = Math.max(1, Math.round(h * this.density))
      if (c.width === cw && c.height === ch) continue
      c.width = cw
      c.height = ch
      this.drawnY = -1 // a new size leaves the canvas empty
    }
  }

  /** time is in seconds, dt the time since the last call in milliseconds. Returns what it shows now, or null if that is still the same. */
  frame(time: number, dt: number): Shot | null {
    if (this.gone) return null
    this.watchPace(dt)
    const { gl, pointer, page } = this
    const { w, h } = this.size
    this.owed += dt
    const looking = Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.004
    if (page.gone === 1 && page.y === this.drawnY && !looking && this.owed < REST && !this.next) return null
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
    const hurry = this.drawnY < 0 || Math.abs(view.y - this.lastY) > FAST * this.owed
    this.lastY = view.y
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
    const shown = this.paintLand(shot, hurry)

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
    if (shown && evening > 0.02) {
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
    return shown
  }

  /** Paints this shot, or one more strip of the one it is at. Returns the one that is finished, if any. */
  private paintLand(shot: Shot, hurry: boolean) {
    const { gl, parts, sheet } = this
    const { width, height } = this.canvas
    if (this.fresh) return this.paintFirst(shot)
    if (parts === 1) {
      this.next = null
      this.land.paint(shot, width, height)
      return shot
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame)
    if (sheet.w !== width || sheet.h !== height) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, sheet.pixels)
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sheet.pixels)
      Object.assign(sheet, { w: width, h: height })
    }
    if (hurry || !this.next) {
      this.next = shot
      this.row = 0
    }
    // Either way it is the same fraction of the work: all of a picture with fewer pixels, or a strip of a full one.
    const w = hurry ? Math.round(width / Math.sqrt(parts)) : width
    const h = hurry ? Math.round(height / Math.sqrt(parts)) : height
    const from = this.row
    this.row = hurry ? h : Math.min(h, from + Math.ceil(h / parts))
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, from, w, this.row - from)
    this.land.paint(this.next, w, h)
    gl.disable(gl.SCISSOR_TEST)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
    const shown = this.row === h ? this.next : null
    if (shown) {
      gl.clear(gl.COLOR_BUFFER_BIT) // a copy alone may not count as something new to show
      gl.blitFramebuffer(0, 0, w, h, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
      this.next = null
    } else gl.flush() // or the browser may keep the strips and have them all painted at the end
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, width, height)
    return shown
  }

  /** Paints the first picture at once, but strip by strip, and times it: a slow device needn't be late first to get its parts. */
  private paintFirst(shot: Shot) {
    this.fresh = false
    const { gl } = this
    const { width, height } = this.canvas
    const strip = Math.ceil(height / PARTS)
    const done = () => {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) // has to wait until everything is painted
      return performance.now()
    }
    let from = 0
    gl.enable(gl.SCISSOR_TEST)
    for (let i = 0; i < PARTS; i++) {
      gl.scissor(0, i * strip, width, strip)
      this.land.paint(shot, width, height)
      if (i) gl.flush()
      else from = done() // the first one also waits for the pictures
    }
    gl.disable(gl.SCISSOR_TEST)
    this.paceInOne = ((done() - from) * PARTS) / (PARTS - 1)
    this.parts = Math.min(PARTS, Math.ceil(this.paceInOne / LATE) || 1)
    return shot
  }

  /** Paints in more parts while the frames arrive late, and in fewer once they have been on time for a while. */
  private watchPace(dt: number) {
    if (dt <= 0) return
    this.frames++
    this.spent += dt
    this.longest = Math.max(this.longest, dt)
    const spent = this.spent - this.longest // the tab may have been asleep that long
    if (spent < WATCH) return
    const pace = spent / (this.frames - 1)
    this.frames = this.spent = this.longest = 0
    const { paceInOne } = this
    this.paceInOne = Infinity
    if (pace <= LATE) this.late = LATE
    if (pace <= this.late) {
      if (++this.onTime < this.patience || this.parts === 1) return
      this.parts--
      this.onTime = -1 // on trial
      return
    }
    if (this.onTime < 0) this.patience *= 2 // so the next trial comes later
    this.onTime = 0
    if (this.parts < PARTS) {
      this.paceInOne = this.parts === 1 ? pace : paceInOne
      this.parts = Math.min(PARTS, Math.ceil((this.parts * pace) / LATE))
    } else if (pace < SAVING && pace > paceInOne * 0.85) {
      this.late = SAVING // more parts don't help
      this.parts = 1
    }
  }

  dispose() {
    this.gone = true
    this.land.dispose()
    this.gl.deleteBuffer(this.seedBuffer)
    this.gl.deleteVertexArray(this.seeds)
    this.gl.deleteRenderbuffer(this.sheet.pixels)
    this.gl.deleteFramebuffer(this.sheet.frame)
    this.petals.dispose()
    this.flies.dispose()
  }
}
