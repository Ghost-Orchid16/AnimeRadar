import painting from './painting.json'
import { COPY_FRAG, FLY_FRAG, FLY_VERT, GLASS_FRAG, PETAL_FRAG, PETAL_VERT, SCENE_FRAG, SCREEN_VERT } from './shaders'
import { dollyAt, isNarrow, lightAt, smooth, viewAt, type Dolly, type View } from './view'

/*
  Draws the landscape behind the page. It was path-traced ahead of time (see
  art/), so all that happens here is one pass that stacks the finished layers,
  plus a few dozen petals. Below the scene a small copy of it melts into
  frosted glass. Resolution drops by itself if a device can't keep up.
  The petals have a canvas of their own, so they can fall in front of the words.
*/

const files = import.meta.glob<string>('../assets/scene/*.webp', { eager: true, query: '?url', import: 'default' })
const fileFor = (name: string) => files[`../assets/scene/${name}.webp`]

export const TIMES = ['noon', 'golden', 'dusk'] as const
export const stillFor = (time: (typeof TIMES)[number]) => fileFor(`still-${time}`)

const LAYERS = ['bank', 'clouds', 'far', 'mid', 'near'] as const
type Layer = keyof typeof painting.layers
type Pictures = Record<(typeof LAYERS)[number], WebGLTexture>

/** The ends of these join up, so they can drift past for ever. */
const isStrip = (layer: Layer) => layer === 'streaks' || layer === 'bank' || layer === 'clouds'

/** Left, top, width and height of a layer in the painting. Upright phones have the left part of the land cut off. */
const boxOf = (layer: Layer, narrow: boolean) => {
  const [x0, y0, x1, y1] = painting.layers[layer]
  const cut = narrow && !isStrip(layer) ? painting.narrow : 0
  return { x: x0 + cut, y: y0, w: x1 - x0 - cut, h: y1 - y0 }
}

const LIGHTS = TIMES.map((t) => painting.light[t])
const PETALS = 46 // uSeeds in the petals' shader has room for as many
const WALK = 3.5 // screens of scrolling from noon to dusk
const MAX_PIXELS = 2_600_000
const QUALITY = [1, 0.8, 0.64, 0.5]
const SHARP = 0.55 // how much finer a mip level to read than the size on screen asks for

const CROSSING = 70 // seconds a cloud takes across the screen
const FARTHER = 0.8 // the pace of the ones along the horizon, next to the near ones
const ROUND = 20_000 // painting pixels after which every noise that drifts along is back where it began
const THIN = 0.76 // how much of a cloud goes behind the headline
const THIN_LATE = 0.45 // and behind the questions, where the dusk has darkened it already

const REACH = 0.55 // how far above its sections the glass begins to melt the scene, in screens
const BLUR = 0.11 // of the longer side of the screen
const CLIMB = 520 // painting pixels the view behind the glass rises on the way down the page
const SMALL = 8 // how many times smaller the scene is drawn once it is all behind glass
const CALM = 0.2 // seconds between two drawings of it then, unless the page moves

/** What one frame shows, worked out once and painted at whatever sizes are needed. */
type Shot = { time: number; from: number; to: number; m: number; view: View; dolly: Dolly; words: Box; thin: number }
/** Left, top, right and bottom, in CSS pixels from the corner of the screen. */
export type Box = [number, number, number, number]
/** A picture painted for later use in the same frame. */
type Sketch = { picture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mixAll = (a: number[], b: number[], t: number) => a.map((v, i) => mix(v, b[i], t))

/** The scene shader's pictures, in the order paint() binds them. */
const SAMPLERS = ['uBankA', 'uCloudA', 'uFarA', 'uMidA', 'uNearA', 'uBankB', 'uCloudB', 'uFarB', 'uMidB', 'uNearB', 'uStreaks', 'uBend', 'uNoise']

/** Soft noise that repeats seamlessly, one kind per colour channel. */
function noisePixels(size: number) {
  const out = new Uint8Array(size * size * 4)
  let seed = 7
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let ch = 0; ch < 3; ch++) {
    const sum = new Float32Array(size * size)
    let total = 0
    for (let cells = 4, amp = 1; cells <= 64; cells *= 2, amp *= 0.5) {
      const grid = Float32Array.from({ length: cells * cells }, rand)
      const k = cells / size
      for (let y = 0; y < size; y++) {
        const gy = y * k
        const y0 = Math.floor(gy)
        const fy = (gy - y0) ** 2 * (3 - 2 * (gy - y0))
        const a = y0 * cells
        const b = ((y0 + 1) % cells) * cells
        for (let x = 0; x < size; x++) {
          const gx = x * k
          const x0 = Math.floor(gx)
          const x1 = (x0 + 1) % cells
          const fx = (gx - x0) ** 2 * (3 - 2 * (gx - x0))
          sum[y * size + x] += amp * mix(mix(grid[a + x0], grid[a + x1], fx), mix(grid[b + x0], grid[b + x1], fx), fy)
        }
      }
      total += amp
    }
    for (let i = 0; i < sum.length; i++) out[i * 4 + ch] = (sum[i] / total) * 255
  }
  return out
}

export class Scene {
  private gl: WebGL2RenderingContext
  private air: WebGL2RenderingContext // only for the petals
  private programs: { scene: Program; petals: Program; flies: Program; glass: Program; copy: Program }
  private sets: (Pictures | null)[] = [null, null, null]
  private sketches: Record<string, Sketch> = {}
  private streaks: WebGLTexture
  private streaksDetail: Promise<number> | null = null
  private bend: WebGLTexture
  private noise: WebGLTexture
  private seeds: WebGLVertexArrayObject
  private seedBuffer: WebGLBuffer
  private narrow = false
  private detail = [1, 1, 1, 1, 1, 1] // picture pixels per painting pixel, for the streaks and each layer
  private size = { w: 1, h: 1 } // CSS pixels
  private words: Box[] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]
  private pane = Infinity // from the top of the screen to where the glass sections begin, in CSS pixels
  private below = 0 // how far down the rest of the page, from 0 to 1
  private climbed = 0
  private small = false
  private drawnAt = -Infinity
  private drawnPane = 0
  private progress = 0
  private light = 0
  private waiting = true
  private quality = 0
  private pace = 16
  private steady = 0
  private paceAtFull = 0
  private settled = false
  private run = 0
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
    this.programs = {
      scene: new Program(gl, SCREEN_VERT, SCENE_FRAG),
      petals: new Program(air, PETAL_VERT, PETAL_FRAG),
      flies: new Program(gl, FLY_VERT, FLY_FRAG),
      glass: new Program(gl, SCREEN_VERT, GLASS_FRAG),
      copy: new Program(gl, SCREEN_VERT, COPY_FRAG),
    }
    air.enable(air.BLEND)
    air.blendFunc(air.ONE, air.ONE_MINUS_SRC_ALPHA)
    this.programs.petals.use()
    this.programs.petals.vec4s('uSeeds', Array.from({ length: PETALS * 4 }, Math.random))
    this.streaks = this.texture(gl.REPEAT)
    this.noise = this.texture(gl.REPEAT, gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels(256))
    gl.generateMipmap(gl.TEXTURE_2D)
    this.bend = this.texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) // no wind until its map is here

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
    const run = ++this.run // a later call replaces an earlier one, which then resolves to false
    this.narrow = isNarrow(this.size.w, this.size.h)
    this.sets.forEach((set) => this.free(set))
    this.sets = [null, null, null]
    const first = Math.round(lightAt(this.progress))
    this.streaksDetail ??= this.fetchPicture('streaks', this.streaks, true).then((width) => width / boxOf('streaks', false).w)
    const [streaks] = await Promise.all([this.streaksDetail, this.fetchSet(first, run)])
    if (this.gone || run !== this.run) return false
    this.detail[0] = streaks
    this.light = first
    this.waiting = true
    // The rest follows quietly, nearest light first.
    void (async () => {
      await this.fetchPicture('wind', this.bend).catch(() => {})
      for (const i of [0, 1, 2].filter((n) => n !== first).sort((a, b) => Math.abs(a - first) - Math.abs(b - first))) {
        await this.fetchSet(i, run).catch(() => {})
      }
    })()
    return true
  }

  /** A phone turned on its side sees more of the painting than was fetched for it. */
  get outgrown() {
    return this.narrow && !isNarrow(this.size.w, this.size.h)
  }

  private async fetchSet(i: number, run: number) {
    if (run !== this.run) return
    const gl = this.gl
    const { narrow } = this
    const set = {} as Pictures
    const detail = await Promise.all(
      LAYERS.map(async (layer) => {
        set[layer] = this.texture(isStrip(layer) ? gl.REPEAT : gl.CLAMP_TO_EDGE)
        const width = await this.fetchPicture(`${layer}-${TIMES[i]}-${narrow ? 'tall' : 'wide'}`, set[layer])
        return width / boxOf(layer, narrow).w
      }),
    )
    if (this.gone || run !== this.run) return this.free(set)
    this.sets[i] = set
    this.detail = [this.detail[0], ...detail]
  }

  private free(set: Pictures | null) {
    if (set) Object.values(set).forEach((t) => this.gl.deleteTexture(t))
  }

  /** Resolves to the width of the picture. A grey one is kept in a single channel. */
  private async fetchPicture(name: string, into: WebGLTexture, grey = false) {
    const res = await fetch(fileFor(name))
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    // Decoded away from the main thread, with the colour already weighted by alpha.
    const image = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })
    await uploadTurn() // one upload per frame, so scrolling never waits for a stack of them
    const { width } = image
    if (this.gone) return width
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, into)
    gl.texImage2D(gl.TEXTURE_2D, 0, grey ? gl.R8 : gl.RGBA, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    image.close()
    return width
  }

  private texture(wrapX: number = this.gl.CLAMP_TO_EDGE, wrapY: number = this.gl.CLAMP_TO_EDGE) {
    const gl = this.gl
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapY)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }

  /** Somewhere to paint other than the screen. Kept from frame to frame, and made anew when its size changes. */
  private sketch(name: string, w: number, h: number) {
    const gl = this.gl
    const s = (this.sketches[name] ??= { picture: this.texture(), frame: gl.createFramebuffer(), w: 0, h: 0 })
    if (s.w !== w || s.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, s.picture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.picture, 0)
      Object.assign(s, { w, h })
    }
    return s
  }

  setProgress(t: number) {
    this.progress = t
  }

  /** Where the glass sections begin, in CSS pixels from the top of the screen, and how far down the rest of the page it is. */
  setPane(top: number, below: number) {
    this.pane = top
    this.below = below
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h))) * QUALITY[this.quality]
    for (const c of [this.canvas, this.front]) {
      const k = c === this.canvas && this.small ? dpr / SMALL : dpr
      const cw = Math.max(1, Math.round(w * k))
      const ch = Math.max(1, Math.round(h * k))
      if (c.width === cw && c.height === ch) continue
      c.width = cw
      c.height = ch
      this.drawnAt = -Infinity // a new size leaves the canvas empty
    }
  }

  /** dt is the time since the last frame in milliseconds; time is in seconds. */
  frame(time: number, dt: number) {
    if (this.gone) return
    this.watchPace(dt)
    const gl = this.gl
    const { w, h } = this.size
    const s = Math.min(dt, 60) / 1000
    const t = this.progress

    // Follow the light, and ease into it if its pictures arrived late.
    const want = lightAt(t)
    const have = this.sets.flatMap((set, i) => (set ? [i] : []))
    if (!have.length) return
    let target = Math.min(Math.max(want, have[0]), have[have.length - 1])
    if (!this.sets[Math.floor(target)] || !this.sets[Math.ceil(target)]) target = have[0]
    if (target !== want) this.waiting = true
    if (this.waiting) {
      this.light += Math.min(Math.max(target - this.light, -s * 1.4), s * 1.4)
      if (target === want && Math.abs(target - this.light) < 0.002) this.waiting = false
    } else this.light = want
    const a = Math.min(Math.floor(this.light), 2)
    const b = Math.min(a + 1, 2)
    const m = this.sets[b] ? this.light - a : 0
    const A = LIGHTS[a]
    const B = LIGHTS[b]
    const evening = Math.max(0, this.light - 1)

    const view = viewAt(t, w, h)
    const start = viewAt(0, w, h)

    // Scrolling fast stirs up the air.
    const speed = (Math.abs(t - (this.lastProgress ?? t)) * WALK * h) / Math.max(dt, 8)
    this.rush += (Math.min(speed, 5) * 60 - this.rush) * Math.min(1, s * 4)
    this.lastProgress = t
    this.drift += (s * view.w) / CROSSING
    this.wind += s * (120 + this.rush * 0.6)
    this.blow += s * (24 + this.rush)
    this.drop += s * (30 + this.rush * 0.1)
    this.pointer.x += (this.pointer.tx - this.pointer.x) * Math.min(1, s * 3)
    this.pointer.y += (this.pointer.ty - this.pointer.y) * Math.min(1, s * 3)
    this.climbed += (this.below - this.climbed) * Math.min(1, s * 6)
    view.y -= this.climbed * CLIMB

    // The glass begins to melt the scene well above its sections as they come in, so it never has an edge.
    const reach = REACH * h * smooth(h, h * 0.4, this.pane)
    const melt = { from: this.pane - reach, over: reach + Math.min(150, h * 0.17) }
    const covered = melt.from + melt.over <= 0
    if (covered !== this.small) {
      this.small = covered
      this.resize()
    } else if (covered && Math.abs(this.pane - this.drawnPane) < 0.5 && time - this.drawnAt < CALM) return
    this.drawnAt = time
    this.drawnPane = this.pane

    // On an upright phone the questions stand on a darker shade, so there the clouds can stay as they are.
    const late = t > 0.5
    const thin = late ? (this.narrow ? 0 : THIN_LATE * smooth(0.72, 0.85, t)) : THIN * (1 - smooth(0.12, 0.25, t))
    const shot: Shot = { time, from: a, to: b, m, view, dolly: dollyAt(t), words: this.words[late ? 1 : 0], thin }
    const glass = melt.from < h ? this.melt(shot, melt.from, melt.over) : null
    if (covered) return

    // The scene itself, only as far down as the glass lets it through.
    const full = { w: this.canvas.width, h: this.canvas.height }
    const clear = glass ? Math.min(h, Math.max(0, melt.from + melt.over * 0.1) + 1) : h
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, Math.floor(full.h * (1 - clear / h)), full.w, full.h)
    this.paint(shot, full.w, full.h)

    // Petals, then fireflies after sunset.
    const { air } = this
    air.viewport(0, 0, this.front.width, this.front.height)
    air.clear(air.COLOR_BUFFER_BIT)
    const unit = Math.min(1.25, Math.max(0.85, h / 860))
    const petals = this.programs.petals
    petals.set('uSize', w, h)
    petals.set('uTime', time)
    petals.set('uBlow', this.blow)
    petals.set('uDrop', this.drop)
    petals.set('uShift', ((view.y - start.y) / view.h) * h * 0.8)
    petals.set('uUnit', unit)
    petals.set('uLight', ...mixAll(A.petal, B.petal, m))
    petals.set('uFade', Math.max(0, (t - 0.88) / 0.12))
    air.drawArraysInstanced(air.TRIANGLE_STRIP, 0, 4, this.narrow ? 26 : PETALS)
    if (evening > 0.02) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(this.seeds)
      const flies = this.programs.flies
      flies.use()
      flies.set('uSize', w, h)
      flies.set('uTime', time)
      flies.set('uHorizon', ((painting.horizon - view.y) / view.h) * h)
      flies.set('uUnit', unit)
      flies.set('uFade', evening)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.narrow ? 22 : 40)
      gl.bindVertexArray(null)
    }

    if (glass) {
      gl.scissor(0, 0, full.w, Math.ceil(full.h * (1 - Math.max(0, melt.from) / h)))
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, glass.picture)
      const copy = this.programs.copy
      copy.use()
      copy.int('uPicture', 0)
      copy.set('uCanvas', full.w, full.h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.disable(gl.SCISSOR_TEST)
  }

  /** The landscape, at the size asked for. */
  private paint({ time, from, to, m, view, dolly, words, thin }: Shot, cw: number, ch: number) {
    const gl = this.gl
    const A = LIGHTS[from]
    const B = LIGHTS[to]
    gl.viewport(0, 0, cw, ch)
    gl.disable(gl.BLEND)
    const p = this.programs.scene
    p.use()
    const first = this.sets[from]!
    const second = this.sets[to] ?? first
    ;[...LAYERS.map((l) => first[l]), ...LAYERS.map((l) => second[l]), this.streaks, this.bend, this.noise].forEach((tex, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, tex)
    })
    gl.activeTexture(gl.TEXTURE0)
    SAMPLERS.forEach((n, i) => p.int(n, i))
    const boxes = (['streaks', ...LAYERS] as const).map((l) => boxOf(l, this.narrow))
    p.vec4s('uBox', boxes.flatMap((box) => [box.x, box.y, 1 / box.w, 1 / box.h]))
    const grown = [1, 1, 1, dolly.far, dolly.mid, dolly.near]
    p.floats('uLod', this.detail.map((d, i) => Math.max(0, Math.log2((d * view.w) / cw / grown[i]) - SHARP)))
    p.set('uDrift', (this.drift * FARTHER) % boxes[1].w, this.drift % boxes[2].w, this.drift % ROUND)
    const k = cw / this.size.w
    const [left, top, right, bottom] = words
    p.set('uWords', ((left + right) / 2) * k, ((top + bottom) / 2) * k, ((right - left) / 2) * k, ((bottom - top) / 2) * k)
    p.set('uThin', thin, Math.max(48, this.size.w * 0.18) * k)
    p.set('uCanvas', cw, ch)
    p.set('uView', view.x, view.y, view.w, view.h)
    p.set('uDolly', dolly.far, dolly.mid, dolly.near)
    p.set('uPointer', this.pointer.x * 15, this.pointer.y * 8)
    p.set('uTime', time)
    p.set('uWind', this.wind % 60_000)
    p.set('uMix', m)
    p.set('uStars', Math.max(0, this.light - 1))
    p.set('uMist', mix(A.mist, B.mist, m))
    p.set('uIce', ...mixAll(A.ice, B.ice, m))
    p.floats('uRows', painting.rows)
    p.vec3s('uSkyA', A.sky.flat())
    p.vec3s('uSkyB', B.sky.flat())
    p.set('uSun', mix(A.sun.x, B.sun.x, m), mix(A.sun.y, B.sun.y, m), mix(A.sun.r, B.sun.r, m), mix(A.sun.power, B.sun.power, m))
    p.set('uSunColour', ...mixAll(A.sun.colour, B.sun.colour, m))
    p.set('uRays', mix(A.rays, B.rays, m))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Paints a small copy of the landscape and turns it into glass: straight onto the screen once that is all there is to see. */
  private melt(shot: Shot, from: number, over: number) {
    const gl = this.gl
    const { w, h } = this.size
    const k = this.small ? 1 : 4
    const cw = Math.max(1, Math.round(this.canvas.width / k))
    const ch = Math.max(1, Math.round(this.canvas.height / k))
    const copy = this.sketch(this.small ? 'smaller' : 'copy', cw, ch)
    const glass = this.small ? null : this.sketch('glass', cw, ch)
    gl.bindFramebuffer(gl.FRAMEBUFFER, copy.frame)
    this.paint(shot, cw, ch)
    gl.bindFramebuffer(gl.FRAMEBUFFER, glass && glass.frame)
    gl.bindTexture(gl.TEXTURE_2D, copy.picture)
    gl.generateMipmap(gl.TEXTURE_2D)
    const p = this.programs.glass
    p.use()
    p.int('uScene', 0)
    p.set('uCanvas', cw, ch)
    p.set('uMelt', (from * cw) / w, (over * cw) / w, Math.max(0, Math.log2((Math.max(w, h) * BLUR * cw) / w)))
    p.set('uContent', Math.min(1180, w - 2 * Math.min(104, w * 0.06)) / w)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return glass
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
    const gl = this.gl
    this.sets.forEach((set) => this.free(set))
    Object.values(this.sketches).forEach((s) => {
      gl.deleteTexture(s.picture)
      gl.deleteFramebuffer(s.frame)
    })
    gl.deleteTexture(this.streaks)
    gl.deleteTexture(this.bend)
    gl.deleteTexture(this.noise)
    gl.deleteBuffer(this.seedBuffer)
    gl.deleteVertexArray(this.seeds)
    Object.values(this.programs).forEach((p) => p.dispose())
  }
}

let turn: Promise<unknown> = Promise.resolve()
const uploadTurn = () => (turn = turn.then(() => new Promise((r) => requestAnimationFrame(r))))

/** A shader program that remembers where its uniforms live. */
class Program {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private places = new Map<string, WebGLUniformLocation | null>()

  constructor(gl: WebGL2RenderingContext, vert: string, frag: string) {
    this.gl = gl
    this.program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(this.program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(this.program)
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(this.program)?.map((s) => gl.getShaderInfoLog(s)).join('\n')
      throw new Error(`Shader: ${gl.getProgramInfoLog(this.program)}\n${logs}`)
    }
  }

  private at(name: string) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name))
    return this.places.get(name)!
  }

  use() {
    this.gl.useProgram(this.program)
  }

  int(name: string, v: number) {
    this.gl.uniform1i(this.at(name), v)
  }

  set(name: string, ...v: number[]) {
    const { gl } = this
    const at = this.at(name)
    if (v.length === 1) gl.uniform1f(at, v[0])
    else if (v.length === 2) gl.uniform2f(at, v[0], v[1])
    else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2])
    else gl.uniform4f(at, v[0], v[1], v[2], v[3])
  }

  floats(name: string, v: number[]) {
    this.gl.uniform1fv(this.at(name), v)
  }

  vec3s(name: string, v: number[]) {
    this.gl.uniform3fv(this.at(name), v)
  }

  vec4s(name: string, v: number[]) {
    this.gl.uniform4fv(this.at(name), v)
  }

  dispose() {
    this.gl.deleteProgram(this.program)
  }
}
