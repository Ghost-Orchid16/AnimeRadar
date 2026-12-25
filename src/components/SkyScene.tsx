import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Petals } from './Petals'
import glass from '../assets/glass.webp'
import painting from '../scene/painting.json'
import { Scene, stillFor, type Box } from '../scene/Scene'
import { lightAt, viewAt } from '../scene/view'
import { isLocked, prefersStill } from '../lib/scroll'

gsap.registerPlugin(ScrollTrigger, useGSAP)

/*
  The hero. Scrolling tilts the camera down out of a blue sky and walks it into
  a flower meadow while noon turns to golden hour and then to dusk. The scene
  then stays behind the rest of the page, melting into glass.

  A finished picture of the first view is there at once. The moving scene fades
  in over it when its layers have loaded. Without WebGL the finished pictures
  cross-fade instead, and with reduced motion there is one still of the evening.
  Until the scene runs, a small picture of the glass stands in for the real one.
*/

/** Everything has settled at this point of the scroll, and holds while the page moves on. */
const SETTLE = 0.915

type Props = {
  opening: ReactNode
  closing: ReactNode
  /** Told the time of day while it changes: 0 is noon, 1 golden hour, 2 dusk. */
  onLight: (light: number) => void
}

export function SkyScene({ opening, closing, onLight }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const progress = useRef(0)
  const placeStills = useRef<() => void>(() => {})
  const [flat, setFlat] = useState(false)

  // Lines the finished pictures up with what the camera sees.
  useLayoutEffect(() => {
    if (prefersStill()) return
    const el = root.current!
    const stage = el.querySelector<HTMLElement>('.scenery')!
    placeStills.current = () => {
      const w = stage.clientWidth
      const v = viewAt(progress.current, w, stage.clientHeight)
      const light = lightAt(progress.current)
      const s = w / v.w
      el.querySelectorAll<HTMLElement>('.sky__still').forEach((img, i) => {
        img.style.transform = `translate(${-v.x * s}px, ${(painting.top - v.y) * s}px) scale(${s})`
        img.style.opacity = String(Math.min(1, Math.max(0, light + 1 - i)))
      })
    }
    placeStills.current()
    const again = () => placeStills.current()
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [flat])

  useEffect(() => {
    if (prefersStill()) return
    const el = root.current!
    const stage = el.querySelector<HTMLElement>('.scenery')!
    const open = el.querySelector<HTMLElement>('.sky__copy--open')!
    const close = el.querySelector<HTMLElement>('.sky__copy--close')!
    const evening = document.querySelector<HTMLElement>('.evening')!
    const page = document.documentElement
    let stopped = false
    let resizing = 0
    let s: Scene | null = null

    const giveUp = () => {
      page.classList.remove('is-live')
      setFlat(true)
    }
    const show = async () => {
      page.classList.remove('is-live')
      placeStills.current()
      if ((await s!.load()) && !stopped) page.classList.add('is-live')
    }
    const draw = (time: number, delta: number) => {
      const { top } = evening.getBoundingClientRect()
      const left = page.scrollHeight - window.scrollY - window.innerHeight
      s!.setPane(top, top < 0 ? top / (top - left) : 0)
      s!.frame(time, delta)
    }
    // Rests while a panel is open.
    const tick = (time: number, delta: number) => {
      if (!isLocked()) draw(time, delta)
    }
    // From the layout, not from the screen, where the words may be on the move.
    const boxOf = (e: HTMLElement, x = 0, y = 0): Box => [
      x + e.offsetLeft,
      y + e.offsetTop,
      x + e.offsetLeft + e.offsetWidth,
      y + e.offsetTop + e.offsetHeight,
    ]
    const placeWords = () => {
      const lines = [...open.querySelectorAll<HTMLElement>('.line > span, .sky__lede')].map((e) => boxOf(e, open.offsetLeft, open.offsetTop))
      const side = (i: number, pick: typeof Math.min) => pick(...lines.map((b) => b[i]))
      s?.setWords([side(0, Math.min), side(1, Math.min), side(2, Math.max), side(3, Math.max)], boxOf(close))
    }
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizing)
      resizing = window.setTimeout(() => {
        s!.resize()
        placeWords()
        draw(gsap.ticker.time, 0) // at once, even behind a panel: a new size leaves the canvas empty
        if (s!.outgrown) show().catch(giveUp)
      }, 120)
    })
    const look = (e: PointerEvent) => s?.lookAt((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)

    // A moment's pause lets the page paint before the graphics start up.
    const starting = window.setTimeout(async () => {
      try {
        s = new Scene(canvas.current!, front.current!, giveUp)
        s.setProgress(progress.current)
        scene.current = s
        placeWords()
        document.fonts.ready.then(placeWords)
        await show()
        if (stopped) return
        gsap.ticker.add(tick)
        ro.observe(stage)
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) window.addEventListener('pointermove', look)
      } catch (err) {
        console.warn('The moving scene could not start, so the still pictures stay.', err)
        if (!stopped) giveUp()
      }
    }, 80)

    return () => {
      stopped = true
      window.clearTimeout(starting)
      window.clearTimeout(resizing)
      gsap.ticker.remove(tick)
      ro.disconnect()
      window.removeEventListener('pointermove', look)
      page.classList.remove('is-live')
      s?.dispose()
      s = scene.current = null
    }
  }, [])

  useGSAP(
    () => {
      const el = root.current!.querySelector<HTMLElement>('.sky')!
      const open = el.querySelector<HTMLElement>('.sky__copy--open')!
      const close = el.querySelector<HTMLElement>('.sky__copy--close')!
      const at = (t: number) => t * SETTLE

      const setPhase = (evening: boolean) => {
        const phase = evening ? 'evening' : 'day'
        if (el.dataset.phase === phase) return
        el.dataset.phase = phase
        open.toggleAttribute('inert', evening)
        close.toggleAttribute('inert', !evening)
      }

      const mm = gsap.matchMedia()

      mm.add('(prefers-reduced-motion: reduce)', () => {
        el.dataset.phase = 'still'
      })

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        setPhase(false)
        gsap
          .timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              trigger: el,
              start: 'top top',
              end: 'bottom bottom',
              // Locked to the scroll: smooth scrolling already does the easing.
              scrub: true,
              invalidateOnRefresh: true,
              onUpdate: (self) => {
                progress.current = Math.min(1, self.progress / SETTLE)
                scene.current?.setProgress(progress.current)
                onLight(lightAt(progress.current))
                if (!document.documentElement.classList.contains('is-live')) placeStills.current()
                setPhase(self.progress > at(0.7))
              },
            },
          })
          .to('.sky__cue', { opacity: 0, duration: at(0.05) }, 0)
          .to([open, '.sky__shade--open'], { opacity: 0, duration: at(0.13) }, at(0.12))
          .to(open, { y: -40, duration: at(0.13) }, at(0.12))
          .to('.sky__shade--bar', { opacity: 1, duration: at(0.05) }, at(0.01))
          .to('.sky__shade--bar', { opacity: 0, duration: at(0.13) }, at(0.72))
          .fromTo([close, '.sky__shade--close'], { opacity: 0 }, { opacity: 1, duration: at(0.13) }, at(0.72))
          .fromTo(close, { y: 40 }, { y: 0, duration: at(0.13) }, at(0.72))
          // Nothing moves in the last stretch: the finished scene holds while the page moves on.
          .set({}, {}, 1)

        gsap.from('.scenery__glass', {
          opacity: 0,
          ease: 'none',
          scrollTrigger: { trigger: document.querySelector('.evening'), start: 'top bottom', end: 'top 60%', scrub: true },
        })

        // The title rises into place once, on load.
        gsap.from('.sky__title .line > span', { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.1, delay: 0.2 })
        gsap.from('.sky__lede, .sky__actions, .sky__kana', {
          y: 16,
          opacity: 0,
          duration: 1,
          ease: 'power3.out',
          stagger: 0.08,
          delay: 0.55,
        })
      })

      return () => mm.revert()
    },
    { scope: root },
  )

  const still = prefersStill()

  return (
    <div className="scene" ref={root}>
      <div className="scenery" aria-hidden="true">
        {!still && <img className="sky__still" src={stillFor('noon')} alt="" fetchPriority="high" />}
        {flat && (
          <>
            <img className="sky__still" src={stillFor('golden')} alt="" />
            <img className="sky__still" src={stillFor('dusk')} alt="" />
          </>
        )}
        <img className="scenery__glass" src={glass} alt="" />
        {!still && <canvas className="sky__live" ref={canvas} />}
      </div>
      <section className="sky" aria-label="Find your next anime">
        <div className="sky__stage">
          {still && <img className="sky__evening" src={stillFor('golden')} alt="" />}
          <div className="sky__shade sky__shade--open" aria-hidden="true" />
          <div className="sky__shade sky__shade--bar" aria-hidden="true" />
          <div className="sky__shade sky__shade--close" aria-hidden="true" />
          <div className="sky__copy sky__copy--open">{opening}</div>
          <div className="sky__copy sky__copy--close">{closing}</div>
          <p className="sky__cue" aria-hidden="true">
            Scroll, and watch the sky change
          </p>
        </div>
        {!still && (
          <div className="sky__front">
            {flat ? <Petals count={40} /> : <canvas className="sky__live" ref={front} aria-hidden="true" />}
          </div>
        )}
      </section>
    </div>
  )
}
