import { Program, texture } from './gl'
import painting from './painting.json'
import { SCENE_FRAG, SCREEN_VERT } from './shaders'
import type { Dolly, View } from './view'
import { afterOpening } from '../lib/loading'

/*
  The painting in one graphics context: its pictures, and the one pass that
  stacks them. It was path-traced ahead of time (see art/). The page uses it
  twice: for the view itself, and for the copy of it that the glass bends.
*/

const files = import.meta.glob<string>('../assets/scene/*.webp', { eager: true, query: '?url', import: 'default' })
const fileFor = (name: string) => files[`../assets/scene/${name}.webp`]

export const TIMES = ['noon', 'golden', 'dusk'] as const
/** The whole painting as one picture. index.html fetches the first one early, by the same rule. */
export const stillFor = (time: (typeof TIMES)[number]) => fileFor(`still-${time}${window.matchMedia('(min-width: 1000px)').matches ? '-wide' : ''}`)

const LAYERS = ['bank', 'clouds', 'far', 'mid', 'near'] as const
type Layer = keyof typeof painting.layers
type Pictures = Record<(typeof LAYERS)[number], WebGLTexture>

const LIGHTS = TIMES.map((t) => painting.light[t])
const SHARP = 0.55 // how much finer a mip level to read than the size on screen asks for
const FARTHER = 0.8 // the pace of the clouds along the horizon, next to the near ones
const ROUND = 20_000 // painting pixels after which every noise that drifts along is back where it began

/** Left, top, right and bottom, in CSS pixels from the corner of the screen. */
export type Box = [number, number, number, number]

/** Everything one frame shows, worked out once and painted at whatever sizes are needed. */
export type Shot = {
  time: number
  /** 0 is noon, 1 golden hour, 2 dusk. */
  light: number
  /** How far the first stars are out, from 0 to 1. */
  stars: number
  view: View
  dolly: Dolly
  /** How far the near clouds have come, and the wind, in painting pixels. */
  drift: number
  wind: number
  /** From -1 to 1 across the screen. */
  pointer: { x: number; y: number }
  /** Clouds get this much thinner behind these words. */
  words: Box
  thin: number
  /** The screen, in CSS pixels. */
  screen: { w: number; h: number }
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mixAll = (a: number[], b: number[], t: number) => a.map((v, i) => mix(v, b[i], t))

/** The ends of these join up, so they can drift past for ever. */
const isStrip = (layer: Layer) => layer === 'streaks' || layer === 'bank' || layer === 'clouds'

/** Left, top, width and height of a layer in the painting. Upright phones have the left part of the land cut off. */
const boxOf = (layer: Layer, narrow: boolean) => {
  const [x0, y0, x1, y1] = painting.layers[layer]
  const cut = narrow && !isStrip(layer) ? painting.narrow : 0
  return { x: x0 + cut, y: y0, w: x1 - x0 - cut, h: y1 - y0 }
}

/** The shader's pictures, in the order paint() binds them. */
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
let noise: Uint8Array | null = null

export class Landscape {
  readonly program: Program
  private gl: WebGL2RenderingContext
  private sets: (Pictures | null)[] = [null, null, null]
  private streaks: WebGLTexture
  private streaksDetail: Promise<number> | null = null
  private bend: WebGLTexture
  private noise: WebGLTexture
  private narrow = false
  private in4K: boolean
  private detail = [1, 1, 1, 1, 1, 1] // picture pixels per painting pixel, for the streaks and each layer
  private run = 0
  private gone = false

  /** The 4K pictures are more than twice as much to load, and it takes a large screen to see the difference. */
  constructor(gl: WebGL2RenderingContext, in4K = false) {
    this.gl = gl
    this.in4K = in4K
    this.program = new Program(gl, SCREEN_VERT, SCENE_FRAG)
    this.streaks = texture(gl, gl.REPEAT)
    this.noise = texture(gl, gl.REPEAT, gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, (noise ??= noisePixels(256)))
    gl.generateMipmap(gl.TEXTURE_2D)
    this.bend = texture(gl)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) // no wind until its map is here
  }

  /**
   * Fetches the pictures for these times of day (their places in TIMES), one after the other.
   * Resolves to true once the first of them can be painted; the rest follows quietly.
   */
  async load(narrow: boolean, [first, ...rest]: number[]) {
    const run = ++this.run // a later call replaces an earlier one, which then resolves to false
    this.narrow = narrow
    this.sets.forEach((set) => this.free(set))
    this.sets = [null, null, null]
    this.streaksDetail ??= this.fetchPicture('streaks', this.streaks, true).then((width) => width / boxOf('streaks', false).w)
    const [streaks] = await Promise.all([this.streaksDetail, this.fetchSet(first, run)])
    if (this.gone || run !== this.run) return false
    this.detail[0] = streaks
    void (async () => {
      await this.fetchPicture('wind', this.bend).catch(() => {})
      for (const i of rest) await this.fetchSet(i, run).catch(() => {})
    })()
    return true
  }

  /** The times of day it can paint so far. */
  get loaded() {
    return this.sets.flatMap((set, i) => (set ? [i] : []))
  }

  /** The two times of day a light lies between, and how far it is on the way from one to the other. */
  between(light: number) {
    const from = Math.min(Math.floor(light), 2)
    const to = Math.min(from + 1, 2)
    return { from, to, m: this.sets[to] ? light - from : 0, A: LIGHTS[from], B: LIGHTS[to] }
  }

  private async fetchSet(i: number, run: number) {
    if (run !== this.run) return
    const gl = this.gl
    const { narrow } = this
    const kind = narrow ? 'tall' : this.in4K ? '4k' : 'wide'
    const set = {} as Pictures
    const detail = await Promise.all(
      LAYERS.map(async (layer) => {
        set[layer] = texture(gl, isStrip(layer) ? gl.REPEAT : gl.CLAMP_TO_EDGE)
        const width = await this.fetchPicture(`${layer}-${TIMES[i]}-${kind}`, set[layer])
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

  /** Paints the shot at the size asked for, or another part of the painting than the shot's own view. */
  paint({ time, light, stars, view, dolly, drift, wind, pointer, words, thin, screen }: Shot, cw: number, ch: number, part = view) {
    const gl = this.gl
    const { from, to, m, A, B } = this.between(light)
    gl.viewport(0, 0, cw, ch)
    gl.disable(gl.BLEND)
    const p = this.program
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
    p.floats('uLod', this.detail.map((d, i) => Math.max(0, Math.log2((d * part.w) / cw / grown[i]) - SHARP)))
    p.set('uDrift', (drift * FARTHER) % boxes[1].w, drift % boxes[2].w, drift % ROUND)
    const k = cw / screen.w
    const [left, top, right, bottom] = words
    const lead = ((view.y - part.y) / part.h) * ch // above the screen, if the part begins there
    p.set('uWords', ((left + right) / 2) * k, ((top + bottom) / 2) * k + lead, ((right - left) / 2) * k, ((bottom - top) / 2) * k)
    p.set('uThin', thin, Math.max(48, screen.w * 0.18) * k)
    p.set('uCanvas', cw, ch)
    p.set('uView', part.x, part.y, part.w, part.h)
    p.set('uBar', view.y + view.h * 0.04, view.y + view.h * 0.2)
    p.set('uDolly', dolly.far, dolly.mid, dolly.near)
    p.set('uPointer', pointer.x * 15, pointer.y * 8)
    p.set('uTime', time)
    p.set('uWind', wind % 60_000)
    p.set('uMix', m)
    p.set('uStars', stars)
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

  dispose() {
    this.gone = true
    this.sets.forEach((set) => this.free(set))
    ;[this.streaks, this.bend, this.noise].forEach((t) => this.gl.deleteTexture(t))
    this.program.dispose()
  }
}

let turn: Promise<unknown> = Promise.resolve()
const uploadTurn = () => (turn = turn.then(afterOpening).then(() => new Promise((r) => requestAnimationFrame(r))))
