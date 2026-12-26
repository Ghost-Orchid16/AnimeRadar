import { useEffect } from 'react'
import gsap from 'gsap'
import { prefersStill } from '../lib/scroll'

/** Whatever stands for one anime, and the groups in which they make room for each other. */
const SHOW = '.card:not(.card--waiting), .match, .neighbour, .seed, .starter, .details__near li'
const GROUP = '.matches, .season, .neighbours__sample, .starters, .details__near'

const GROW = 18 // pixels wider, so a large one grows by a smaller share
const ROOM = 8 // pixels the ones next to it give way, on top of what it takes up
const FADE = 0.68 // what is left of that push one place further on, so that none of them meet
const TIME = 0.4 // seconds all of it takes
const FAST = 0.4 // pixels per millisecond the page scrolls, and nothing comes forward

let out: HTMLElement | null = null
let displaced: HTMLElement[] = []
let until = 0

/** Some of them are on the move, and their glass has to go with them. */
export const isPopping = () => performance.now() < until

/** To a whole pixel of the screen, which keeps the words sharp. */
const whole = (n: number) => Math.round(n * window.devicePixelRatio) / window.devicePixelRatio

/** Where it is when nothing moves it, and how large. */
function placeOf(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return {
    x: r.left + r.width / 2 - Number(gsap.getProperty(el, 'x')),
    y: r.top + r.height / 2 - Number(gsap.getProperty(el, 'y')),
    w: el.offsetWidth,
    h: el.offsetHeight,
  }
}

/** Brings one forward and pushes the others away from it, the nearest the most. Without one, everything goes back. */
function popOut(el: HTMLElement | null) {
  if (el === out) return
  out?.classList.remove('is-out')
  el?.classList.add('is-out')
  out = el
  until = performance.now() + TIME * 1000 + 200

  const moves: [HTMLElement, gsap.TweenVars][] = []
  if (el) {
    const me = placeOf(el)
    const grow = Math.min(0.08, Math.max(0.03, GROW / me.w))
    moves.push([el, { x: 0, y: 0, scale: 1 + grow }])
    for (const other of el.closest(GROUP)!.querySelectorAll<HTMLElement>(SHOW)) {
      if (other === el) continue
      const it = placeOf(other)
      // How many places away it is, across and down.
      const across = (2 * (it.x - me.x)) / (it.w + me.w)
      const down = (2 * (it.y - me.y)) / (it.h + me.h)
      const places = Math.max(Math.abs(across), Math.abs(down))
      if (places > 5) continue
      const push = FADE ** (places - 1) / Math.hypot(across, down)
      const x = whole(across * push * ((me.w * grow) / 2 + ROOM))
      const y = whole(down * push * ((me.h * grow) / 2 + ROOM))
      moves.push([other, { x, y, scale: 1 }])
    }
  }
  const moving = moves.map(([item]) => item)
  for (const item of displaced) {
    if (!moving.includes(item)) moves.push([item, { x: 0, y: 0, scale: 1, clearProps: 'transform,willChange' }])
  }
  for (const [item, move] of moves) {
    // On the way it is a finished picture that only gets shifted, or the browser would draw all of them anew in every frame.
    item.style.willChange = 'transform'
    gsap.to(item, { duration: TIME, ease: 'power3.out', force3D: true, overwrite: true, clearProps: 'willChange', ...move })
  }
  displaced = moving
}

/**
 * The anime under the mouse pops out a little, and the ones around it are pushed
 * aside. Starts afresh whenever a panel opens or closes.
 */
export function usePopOut(panels: number) {
  useEffect(() => {
    if (prefersStill()) return
    let wanted: HTMLElement | null = null
    let timer = 0
    let last = { y: 0, time: 0 }
    let rushed = -9 // the last frame in which the page scrolled fast. The end, where it glides to a stop, doesn't count
    // Those that rush past under the mouse stay as they are.
    const settle = () => {
      const rushing = gsap.ticker.frame - rushed < 4
      popOut(rushing && wanted !== out ? null : wanted)
      if (rushing && wanted) timer = window.setTimeout(settle, 30)
    }
    const want = (el: HTMLElement | null) => {
      if (el === wanted) return
      wanted = el
      window.clearTimeout(timer)
      if (el) settle()
      else timer = window.setTimeout(settle, 100) // so that it stays while the mouse crosses the gap to the next one
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') want((e.target as Element).closest<HTMLElement>(SHOW))
    }
    const leave = () => want(null)
    const scroll = ({ target, timeStamp: time }: Event) => {
      const y = target === document ? window.scrollY : (target as Element).scrollTop
      if (Math.abs(y - last.y) > (time - last.time) * FAST) rushed = gsap.ticker.frame
      last = { y, time }
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('scroll', scroll, { capture: true, passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      document.removeEventListener('pointerover', over)
      document.removeEventListener('scroll', scroll, { capture: true })
      document.documentElement.removeEventListener('pointerleave', leave)
      window.clearTimeout(timer)
      popOut(null)
    }
  }, [panels])
}
