import { Landscape, type Shot } from './Landscape'
import { Program, texture } from './gl'
import painting from './painting.json'
import { GLASS_FRAG, GLASS_VERT } from './shaders'
import { isNarrow } from './view'

/*
  The pieces of glass on the page: anything with the class "glass". Each one
  bends the landscape behind it at its edges.

  They are drawn on a canvas that lies in the page and scrolls along with it, so
  a piece never comes loose from its words, however late a frame is. Only the
  bent view in its edges can be a frame old, and nobody sees that.
*/

const SPARE = 120 // CSS pixels the canvas reaches past the top and bottom of the screen, for scrolling that is ahead of the last frame
const BEYOND = 48 // and how much of the landscape is there past the screen, for pieces that are only halfway in
const COPY = 0.45 // the size of the copy of the landscape, next to the screen. A bent view is squeezed, so more would not be seen
const DENSE = 1.5 // canvas pixels per CSS pixel, at the most

const EVENING = 2
const SUN = painting.light.dusk.sun

const PICTURES = 'button.poster, .player__frame, .starter > img' // on top of a piece, and nothing shows through them
const TUCK = 14 // CSS pixels the glass reaches in under them, for their round corners and for the one that tilts

/** How a piece is cut, in CSS pixels: its corners, how wide the rounded edge is, how deep the glass, and what is hidden behind a picture. */
type Cut = { radius: number; edge: number; depth: number; hidden: [number, number, number, number] }

export class Glass {
  private gl: WebGL2RenderingContext
  private land: Landscape
  private lens: Program
  private copy: { picture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number }
  private copied: Shot | null = null // what is on it
  private pieces = document.getElementsByClassName('glass') // stays up to date by itself
  private cuts = new WeakMap<Element, Cut>()
  private canvas: HTMLCanvasElement
  private stage: HTMLElement
  private size = { w: 0, h: 0, density: 0 }
  private ready = false
  private empty = true
  private glow = 0
  private gone = false

  /** Draws on the canvas, which has to fill a box as large as the page. The stage is what the landscape itself fills. */
  constructor(canvas: HTMLCanvasElement, stage: HTMLElement, onLost: () => void) {
    this.canvas = canvas
    this.stage = stage
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false })
    if (!gl) throw new Error('No room for the glass')
    this.gl = gl
    canvas.addEventListener('webglcontextlost', () => {
      this.gone = true
      onLost()
    })
    this.land = new Landscape(gl)
    this.lens = new Program(gl, GLASS_VERT, GLASS_FRAG)
    this.copy = { picture: texture(gl, gl.MIRRORED_REPEAT, gl.MIRRORED_REPEAT), frame: gl.createFramebuffer(), w: 0, h: 0 }
  }

  /** Fetches the evening, the only light there is behind the glass. Again when the screen has turned and asks for other pictures. */
  async load() {
    this.ready = false
    this.copied = null
    const narrow = isNarrow(this.stage.clientWidth, this.stage.clientHeight)
    const [arrived] = await Promise.all([this.land.load(narrow, [EVENING]), this.land.program.built(), this.lens.built()])
    if (arrived) this.ready = true
  }

  /** The page may be laid out differently now. */
  refit() {
    this.cuts = new WeakMap()
  }

  private cutOf(el: Element, box: DOMRect): Cut {
    let cut = this.cuts.get(el)
    if (!cut) {
      const style = getComputedStyle(el)
      const px = (name: string) => parseFloat(style.getPropertyValue(name))
      const p = el.querySelector(PICTURES)?.getBoundingClientRect()
      cut = {
        radius: px('border-top-left-radius'),
        edge: px('--edge'),
        depth: px('--depth'),
        hidden: p
          ? [(p.left + p.right - box.left - box.right) / 2, (p.top + p.bottom - box.top - box.bottom) / 2, p.width / 2 - TUCK, p.height / 2 - TUCK]
          : [0, 0, -1, -1],
      }
      this.cuts.set(el, cut)
    }
    return cut
  }

  /** Follows the view behind the page: the same shot, no denser than that is, and coarser where that takes several frames. Returns false while it can't, because it is not evening yet. */
  draw(shot: Shot, density: number, parts: number) {
    if (this.gone || !this.ready || shot.light < EVENING) return false
    const { gl, canvas, lens } = this
    const { w, h } = shot.screen
    density = Math.min(density, DENSE) * Math.max(0.5, 1 / Math.sqrt(parts))
    const page = canvas.parentElement!.getBoundingClientRect()
    const stage = this.stage.getBoundingClientRect()
    const seen = Array.from(this.pieces, (el) => ({ el, box: el.getBoundingClientRect() })).filter(
      ({ box }) => box.width > 0 && box.top - stage.top < h + SPARE && box.bottom - stage.top > -SPARE,
    )
    if (!seen.length && this.empty) return true
    this.empty = !seen.length

    if (this.size.w !== w || this.size.h !== h || this.size.density !== density) {
      this.size = { w, h, density }
      canvas.width = Math.round(w * density)
      canvas.height = Math.round((h + 2 * SPARE) * density)
      canvas.style.height = `${h + 2 * SPARE}px`
    }
    // Whole pixels of the screen, or it would be smeared a little.
    const dpr = window.devicePixelRatio || 1
    const down = Math.round((stage.top - SPARE - page.top) * dpr) / dpr
    canvas.style.transform = `translateY(${down}px)`
    const top = page.top + down
    const lead = stage.top - top

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (this.empty) return true
    if (shot !== this.copied) this.paintCopy((this.copied = shot))

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.copy.picture)
    const { view, pointer } = shot
    this.glow += ((pointer.x || pointer.y ? 1 : 0) - this.glow) * 0.08
    lens.use()
    lens.int('uView', 0)
    lens.set('uCanvas', w, h + 2 * SPARE)
    const tall = h + 2 * BEYOND
    lens.set('uMap', 1 / w, -1 / tall, 0, 1 + (lead - BEYOND) / tall)
    lens.set('uSun', ((SUN.x - view.x) / view.w) * w, ((SUN.y - view.y) / view.h) * h + lead)
    lens.set('uPointer', ((pointer.x + 1) / 2) * w, ((pointer.y + 1) / 2) * h + lead, this.glow)
    for (const { el, box } of seen) {
      const { radius, edge, depth, hidden } = this.cutOf(el, box)
      const round = Math.min(radius, box.width / 2, box.height / 2)
      lens.set('uRect', box.left - page.left + box.width / 2, box.top - top + box.height / 2, box.width / 2, box.height / 2)
      lens.set('uCut', round, Math.min(edge, round), depth, density)
      lens.set('uHidden', ...hidden)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    return true
  }

  /** A smaller landscape for the glass to bend, with a little more of it at the top and bottom than the screen shows. */
  private paintCopy(shot: Shot) {
    const { gl, copy } = this
    const { view, screen } = shot
    const cw = Math.round(Math.max(300, screen.w * COPY))
    const ch = Math.round(((screen.h + 2 * BEYOND) * cw) / screen.w)
    if (copy.w !== cw || copy.h !== ch) {
      gl.bindTexture(gl.TEXTURE_2D, copy.picture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.bindFramebuffer(gl.FRAMEBUFFER, copy.frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, copy.picture, 0)
      Object.assign(copy, { w: cw, h: ch })
    }
    const more = (BEYOND / screen.h) * view.h
    gl.bindFramebuffer(gl.FRAMEBUFFER, copy.frame)
    this.land.paint({ ...shot, stars: 0 }, cw, ch, { ...view, y: view.y - more, h: view.h + 2 * more }) // stars would be far too large in it
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, copy.picture)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  dispose() {
    this.gone = true
    this.land.dispose()
    this.lens.dispose()
    this.gl.deleteTexture(this.copy.picture)
    this.gl.deleteFramebuffer(this.copy.frame)
  }
}
