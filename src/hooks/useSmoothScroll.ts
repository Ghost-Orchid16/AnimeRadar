import { useEffect } from 'react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { goTo, prefersStill, setLenis } from '../lib/scroll'

gsap.registerPlugin(ScrollTrigger)

/** Inertial scrolling, driven by GSAP's ticker so scrubbed timelines stay in step. Off for reduced motion. */
export function useSmoothScroll() {
  useEffect(() => {
    // Links to a section travel there; Mood Match needs its own stop inside the scene.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.('a[href^="#"]')
      if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey) return
      e.preventDefault()
      goTo(link.getAttribute('href')!.slice(1))
    }
    document.addEventListener('click', onClick)
    if (prefersStill()) return () => document.removeEventListener('click', onClick)

    const lenis = new Lenis({
      lerp: 0.09,
      smoothWheel: true,
      // On a very short or zoomed-in screen the questions scroll on their own.
      prevent: (node) => node.classList.contains('sky__copy--close') && node.scrollHeight > node.clientHeight + 1,
    })
    setLenis(lenis)
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (time: number) => lenis.raf(time * 1000)
    // First in line, so the scroll has moved before anything else in the frame is drawn.
    gsap.ticker.add(tick, false, true)
    gsap.ticker.lagSmoothing(0)
    return () => {
      document.removeEventListener('click', onClick)
      gsap.ticker.remove(tick)
      setLenis(null)
      lenis.destroy()
    }
  }, [])
}
