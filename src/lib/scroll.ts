import type Lenis from 'lenis'

/** Reduced motion: no smooth scrolling, no moving scene, no entrances. */
export const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

let lenis: Lenis | null = null
export const setLenis = (l: Lenis | null) => (lenis = l)

/** Panels hold the page still while they are open. */
let locks = 0
export const isLocked = () => locks > 0
export function lockScroll() {
  if (++locks === 1) {
    lenis?.stop()
    document.documentElement.classList.add('is-locked')
  }
  return () => {
    if (--locks === 0) {
      lenis?.start()
      document.documentElement.classList.remove('is-locked')
    }
  }
}

function go(y: number, duration: number) {
  if (lenis) lenis.scrollTo(y, { duration, force: true })
  else window.scrollTo({ top: y, behavior: prefersStill() ? 'auto' : 'smooth' })
}

/** Scrolls to a section, allowing for the bar on top. */
export function goTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  if (id === 'mood-match' && !prefersStill()) {
    // Mood Match sits at the end of the scene, once the light has settled.
    const sky = el.closest<HTMLElement>('.sky')!
    const top = sky.getBoundingClientRect().top + window.scrollY
    const target = top + (sky.offsetHeight - window.innerHeight) * 0.92
    if (Math.abs(target - window.scrollY) > 40) go(target, window.scrollY < target ? 2.4 : 1.2)
    return
  }
  go(id === 'top' ? 0 : el.getBoundingClientRect().top + window.scrollY - 96, 1.4)
}
