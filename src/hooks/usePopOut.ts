import { useEffect } from 'react'
import gsap from 'gsap'
import { prefersStill } from '../lib/scroll'

/** Whatever stands for one anime, and the groups in which they make room for each other. */
const SHOW = '.card:not(.card--waiting), .match, .neighbour, .seed, .starter, .details__near li'
const GROUP = '.matches, .season, .neighbours__sample, .starters, .details__near'

const GROW = 18 // pixels wider, so a large one grows by a smaller share
const ROOM = 8 // pixels the ones next to it give way, on top of what it takes up
const FADE = 0.68 // what is left of that push one place further on, so that none of them meet

let out: HTMLElement | null = null
let displaced: HTMLElement[] = []
let until = 0

/** Some of them are on the move, and their glass has to go with them. */
export const isPopping = () => performance.now() < until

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
  until = performance.now() + 700

  const moves: [HTMLElement, gsap.TweenVars][] = []
  if (el) {
    const me = placeOf(el)
    const grow = Math.min(0.08, Math.max(0.03, GROW / me.w))
    moves.push([el, { x: 0, y: 0, scale: 1 + grow, duration: 0.45, ease: 'back.out(1.8)' }])
    for (const other of el.closest(GROUP)!.querySelectorAll<HTMLElement>(SHOW)) {
      if (other === el) continue
      const it = placeOf(other)
      // How many places away it is, across and down.
      const across = (2 * (it.x - me.x)) / (it.w + me.w)
      const down = (2 * (it.y - me.y)) / (it.h + me.h)
      const places = Math.max(Math.abs(across), Math.abs(down))
      if (places > 5) continue
      const push = FADE ** (places - 1) / Math.hypot(across, down)
      const x = across * push * ((me.w * grow) / 2 + ROOM)
      const y = down * push * ((me.h * grow) / 2 + ROOM)
      moves.push([other, { x, y, scale: 1, duration: 0.5, ease: 'power3.out' }])
    }
  }
  const moving = moves.map(([item]) => item)
  for (const item of displaced) {
    if (!moving.includes(item)) gsap.to(item, { x: 0, y: 0, scale: 1, duration: 0.45, ease: 'power3.out', overwrite: true, clearProps: 'transform' })
  }
  for (const [item, move] of moves) gsap.to(item, { ...move, overwrite: true })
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
    let scrolled = -10 // the last frame in which something did
    let timer = 0
    // While the page scrolls, the ones that pass under the mouse stay as they are.
    const settle = () => {
      const scrolling = gsap.ticker.frame - scrolled < 10
      popOut(scrolling && wanted !== out ? null : wanted)
      if (scrolling && wanted) timer = window.setTimeout(settle, 100)
    }
    const want = (el: HTMLElement | null) => {
      if (el === wanted) return
      wanted = el
      window.clearTimeout(timer)
      timer = window.setTimeout(settle, 50) // long enough not to follow a mouse that only passes
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') want((e.target as Element).closest<HTMLElement>(SHOW))
    }
    const leave = () => want(null)
    const scroll = () => {
      scrolled = gsap.ticker.frame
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
