import { draw, FIELD, LONG, opensAt, pace, REST } from './circle'

/*
  The loading screen. This file is built on its own and put into index.html (see
  vite.config.ts), so it is there before anything else has arrived.

  It draws in a worker, because the page has its hands full while the site starts
  and would make it stutter. The worker runs this very script. The site says that
  it is ready with window.loading.open().
*/

export type Loading = {
  /** The site can be seen now. */
  open: () => void
  /** Resolves when the window in the middle begins to open. */
  opening: Promise<void>
  /** Resolves when the loading screen is out of the way. */
  gone: Promise<void>
}

declare global {
  interface Window {
    loading?: Loading
  }
}

type Size = { w: number; h: number; density: number }
type Order = { canvas?: OffscreenCanvas; size?: Size; ready?: boolean }
type News = 'soon' | 'opening' | 'gone'

const MOST = 3840 * 2160 // canvas pixels
const LATE = 40 // milliseconds between two frames
const SLOW = 10_000 // milliseconds until it says why it takes so long
const STUCK = 8000 // the most it can take to open, whatever has gone wrong
const NEWS: [News, number][] = [ // seconds of the story after it begins to open
  ['soon', -0.3],
  ['opening', 0],
  ['gone', LONG],
]

/** Plays the circle on a canvas. It keeps turning until it is told that the site is ready. */
function play(canvas: HTMLCanvasElement | OffscreenCanvas, tell: (news: News) => void) {
  const c = canvas.getContext('2d') as CanvasRenderingContext2D
  let size: Size
  let t = 0
  let last = 0
  let late = 0
  let open = Infinity
  let told = 0

  const fit = () => {
    canvas.width = Math.round(size.w * size.density)
    canvas.height = Math.round(size.h * size.density)
  }
  const frame = (now: number) => {
    const spent = last && now - last
    last = now
    t += (Math.min(spent, 66) / 1000) * pace(t, open) // a long stop holds it up, instead of making it jump
    if (spent > LATE && ++late % 6 === 0 && size.density > 0.7) {
      size.density *= 0.7 // too much for this device
      fit()
    }
    c.setTransform(size.density, 0, 0, size.density, 0, 0)
    draw(c, size.w, size.h, t, open)
    while (told < NEWS.length && t >= open + NEWS[told][1]) tell(NEWS[told++][0])
    if (told < NEWS.length) requestAnimationFrame(frame)
  }

  return (order: Order) => {
    if (order.size) {
      size = order.size
      fit()
      if (!last) requestAnimationFrame(frame)
    }
    if (order.ready && open === Infinity) open = opensAt(t)
  }
}

/** The worker's side. */
function work() {
  const tell = (news: News) => (postMessage as (message: News) => void)(news)
  let obey: (order: Order) => void
  onmessage = ({ data }: MessageEvent<Order>) => {
    if (data.canvas) obey = play(data.canvas, tell)
    obey(data)
  }
}

/** The page's side. */
function show() {
  const script = document.currentScript!.textContent!
  const site = document.getElementById('root')!
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!
  const sky = bar.content
  const canvas = document.createElement('canvas')
  canvas.style.cssText = `position:fixed;z-index:100;inset:0;width:100%;height:100%;background:${FIELD};touch-action:none`
  canvas.setAttribute('aria-hidden', 'true')
  const note = document.createElement('p')
  note.setAttribute('role', 'status')
  note.style.cssText =
    'position:fixed;z-index:100;inset:auto 0 max(5vh,28px);margin:0;padding:0 20px;text-align:center;color:#fffbe6;font:17px/1.6 "Zen Kaku Gothic New",system-ui,sans-serif'
  document.body.append(canvas, note)
  bar.content = FIELD
  site.inert = true // nothing behind it can be reached yet

  let worker: Worker | undefined
  let obey: (order: Order) => void
  let begun: () => void
  let left: () => void
  let ready = false
  let stuck = 0
  const opening = new Promise<void>((resolve) => (begun = resolve))
  const gone = new Promise<void>((resolve) => (left = resolve))

  const measure = (): Size => {
    const { clientWidth: w, clientHeight: h } = canvas
    return { w, h, density: Math.min(window.devicePixelRatio, 2, Math.sqrt(MOST / (w * h))) }
  }
  const fit = () => obey({ size: measure() })
  const hold = (e: Event) => {
    e.preventDefault()
    e.stopPropagation() // the smooth scrolling listens as well
  }
  const holdKeys = (e: KeyboardEvent) => {
    if ([' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp'].includes(e.key)) hold(e)
  }
  const slow = window.setTimeout(() => {
    note.innerHTML = 'Still loading. Your internet may be slow right now.<br><a href="" style="color:#ffd34a">Try again</a>'
  }, SLOW)

  // The canvas needs a colour of its own only until the first drawing is on it. A busy page takes a while to see to that.
  const bare = () => {
    canvas.style.background = 'none'
  }
  const begin = () => {
    note.remove()
    bare()
    bar.content = sky
    site.inert = false
    begun()
  }
  const leave = () => {
    if (!canvas.isConnected) return
    begin()
    canvas.remove()
    worker?.terminate()
    window.clearTimeout(stuck)
    window.removeEventListener('resize', fit)
    window.removeEventListener('keydown', holdKeys, true)
    document.removeEventListener('visibilitychange', watch)
    left()
  }
  const hear = (news: News) => ({ soon: bare, opening: begin, gone: leave })[news]()
  // Nothing is drawn while the tab is in the background, so that doesn't count.
  const watch = () => {
    window.clearTimeout(stuck)
    if (ready && !document.hidden) stuck = window.setTimeout(leave, STUCK)
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // One picture of the finished circle, which fades.
    const c = canvas.getContext('2d')!
    obey = ({ size, ready }) => {
      if (size) {
        canvas.width = Math.round(size.w * size.density)
        canvas.height = Math.round(size.h * size.density)
        c.scale(size.density, size.density)
        draw(c, size.w, size.h, REST, Infinity)
      }
      if (ready) {
        begin()
        canvas.animate({ opacity: [1, 0] }, { duration: 500, easing: 'ease-out', fill: 'forwards' }).onfinish = leave
      }
    }
    fit()
  } else
    try {
      worker = new Worker(URL.createObjectURL(new Blob([script], { type: 'text/javascript' })))
      const sheet = canvas.transferControlToOffscreen()
      worker.onmessage = ({ data }: MessageEvent<News>) => hear(data)
      worker.onerror = () => {
        obey = (order) => order.ready && leave()
        if (ready) leave()
      }
      worker.postMessage({ canvas: sheet, size: measure() } satisfies Order, [sheet])
      obey = (order) => worker!.postMessage(order)
    } catch {
      worker?.terminate()
      obey = play(canvas, hear) // an older browser has to draw it on the page itself
      fit()
    }

  window.addEventListener('resize', fit)
  window.addEventListener('keydown', holdKeys, true)
  document.addEventListener('visibilitychange', watch)
  canvas.addEventListener('wheel', hold, { passive: false })
  canvas.addEventListener('touchmove', hold, { passive: false })

  window.loading = {
    opening,
    gone,
    open() {
      if (ready) return
      ready = true
      window.clearTimeout(slow)
      obey({ ready })
      watch()
    },
  }
}

if (typeof document === 'undefined') work()
else show()
