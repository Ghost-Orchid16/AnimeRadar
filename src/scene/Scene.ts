import painting from './painting.json'
import { FLY_FRAG, FLY_VERT, PETAL_FRAG, PETAL_VERT, SCENE_FRAG, SCREEN_VERT } from './shaders'
import { dollyAt, isNarrow, lightAt, viewAt } from './view'

/*
  Draws the hero. The landscape was path-traced ahead of time (see art/), so
  all that happens here is one pass that stacks the finished layers, plus a
  few dozen petals. Resolution drops by itself if a device can't keep up.
  The petals have a canvas of their own, so they can fall in front of the words.
*/

const files = import.meta.glob<string>('../assets/scene/*.webp', { eager: true, query: '?url', import: 'default' })
const fileFor = (name: string) => files[`../assets/scene/${name}.webp`]

export const TIMES = ['noon', 'golden', 'dusk'] as const
export const stillFor = (time: (typeof TIMES)[number]) => fileFor(`still-${time}`)

const LAYERS = ['clouds', 'far', 'mid', 'near'] as const
type Pictures = Record<(typeof LAYERS)[number], WebGLTexture>

/** Left, top, width and height of a layer in the painting. Upright phones have the left part cut off. */
const boxOf = (layer: (typeof LAYERS)[number], narrow: boolean) => {
  const [x0, y0, x1, y1] = painting.layers[layer]
  const cut = narrow ? painting.narrow : 0
  return { x: x0 + cut, y: y0, w: x1 - x0 - cut, h: y1 - y0 }
}

const LIGHTS = TIMES.map((t) => painting.light[t])
const PETALS = 46 // uSeeds in the petals' shader has room for as many
const WALK = 2 // screens of scrolling from noon to dusk
const MAX_PIXELS = 2_600_000
const QUALITY = [1, 0.8, 0.64, 0.5]
const SHARP = 0.55 // how much finer a mip level to read than the size on screen asks for

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mixAll = (a: number[], b: number[], t: number) => a.map((v, i) => mix(v, b[i], t))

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
  private programs: { scene: Program; petals: Program; flies: Program }
  private sets: (Pictures | null)[] = [null, null, null]
  private bend: WebGLTexture
  private noise: WebGLTexture
  private seeds: WebGLVertexArrayObject
  private seedBuffer: WebGLBuffer
  private narrow = false
  private detail = [1, 1, 1, 1] // picture pixels per painting pixel, for each layer
  private size = { w: 1, h: 1 } // CSS pixels
  private progress = 0
  private light = 0
  private waiting = true
  private quality = 0
  private pace = 16
  private steady = 0
  private paceAtFull = 0
  private settled = false
  private run = 0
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
    }
    air.enable(air.BLEND)
    air.blendFunc(air.ONE, air.ONE_MINUS_SRC_ALPHA)
    this.programs.petals.use()
    this.programs.petals.vec4s('uSeeds', Array.from({ length: PETALS * 4 }, Math.random))
    this.noise = this.texture(gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels(256))
    gl.generateMipmap(gl.TEXTURE_2D)
    this.bend = this.texture(gl.CLAMP_TO_EDGE)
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
    await this.fetchSet(first, run)
    if (this.gone || run !== this.run) return false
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
        set[layer] = this.texture(layer === 'clouds' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE)
        const width = await this.fetchPicture(`${layer}-${TIMES[i]}-${narrow ? 'tall' : 'wide'}`, set[layer])
        return width / boxOf(layer, narrow).w
      }),
    )
    if (this.gone || run !== this.run) return this.free(set)
    this.sets[i] = set
    this.detail = detail
  }

  private free(set: Pictures | null) {
    if (set) Object.values(set).forEach((t) => this.gl.deleteTexture(t))
  }

  /** Resolves to the width of the picture. */
  private async fetchPicture(name: string, into: WebGLTexture) {
    const res = await fetch(fileFor(name))
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    // Decoded away from the main thread, with the colour already weighted by alpha.
    const image = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })
    await uploadTurn() // one upload per frame, so scrolling never waits for a stack of them
    const { width } = image
    if (this.gone) return width
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, into)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    image.close()
    return width
  }

  private texture(wrapX: number) {
    const gl = this.gl
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapX === gl.REPEAT ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }

  setProgress(t: number) {
    this.progress = t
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
    const cw = Math.max(1, Math.round(w * dpr))
    const ch = Math.max(1, Math.round(h * dpr))
    for (const c of [this.canvas, this.front]) {
      if (c.width === cw && c.height === ch) continue
      c.width = cw
      c.height = ch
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
    const dolly = dollyAt(t)
    const start = viewAt(0, w, h)

    // Scrolling fast stirs up the air.
    const speed = (Math.abs(t - (this.lastProgress ?? t)) * WALK * h) / Math.max(dt, 8)
    this.rush += (Math.min(speed, 5) * 60 - this.rush) * Math.min(1, s * 4)
    this.lastProgress = t
    this.wind += s * (120 + this.rush * 0.6)
    this.blow += s * (24 + this.rush)
    this.drop += s * (30 + this.rush * 0.1)
    this.pointer.x += (this.pointer.tx - this.pointer.x) * Math.min(1, s * 3)
    this.pointer.y += (this.pointer.ty - this.pointer.y) * Math.min(1, s * 3)

    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.disable(gl.BLEND)
    const p = this.programs.scene
    p.use()
    const first = this.sets[a]!
    const second = this.sets[b] ?? first
    ;[first.clouds, first.far, first.mid, first.near, second.clouds, second.far, second.mid, second.near, this.bend, this.noise].forEach(
      (tex, i) => {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, tex)
      },
    )
    gl.activeTexture(gl.TEXTURE0)
    ;['uCloudA', 'uFarA', 'uMidA', 'uNearA', 'uCloudB', 'uFarB', 'uMidB', 'uNearB', 'uBend', 'uNoise'].forEach((n, i) => p.int(n, i))
    p.vec4s('uBox', LAYERS.flatMap((l) => {
      const box = boxOf(l, this.narrow)
      return [box.x, box.y, 1 / box.w, 1 / box.h]
    }))
    const grown = [1, dolly.far, dolly.mid, dolly.near]
    p.set('uLod', ...this.detail.map((d, i) => Math.max(0, Math.log2((d * view.w) / this.canvas.width / grown[i]) - SHARP)))
    p.set('uCanvas', this.canvas.width, this.canvas.height)
    p.set('uView', view.x, view.y, view.w, view.h)
    p.set('uDolly', dolly.far, dolly.mid, dolly.near)
    p.set('uPointer', this.pointer.x * 15, this.pointer.y * 8)
    p.set('uTime', time)
    p.set('uWind', this.wind % 60_000)
    p.set('uMix', m)
    p.set('uStars', evening)
    p.set('uMist', mix(A.mist, B.mist, m))
    p.floats('uRows', painting.rows)
    p.vec3s('uSkyA', A.sky.flat())
    p.vec3s('uSkyB', B.sky.flat())
    p.set('uSun', mix(A.sun.x, B.sun.x, m), mix(A.sun.y, B.sun.y, m), mix(A.sun.r, B.sun.r, m), mix(A.sun.power, B.sun.power, m))
    p.set('uSunColour', ...mixAll(A.sun.colour, B.sun.colour, m))
    p.set('uRays', mix(A.rays, B.rays, m))
    gl.drawArrays(gl.TRIANGLES, 0, 3)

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
    petals.set('uFade', Math.max(0, (t - 0.88) / 0.12)) // along with .sky__fade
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
