import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Petals } from './Petals'
import painting from '../scene/painting.json'
import { Scene, stillFor } from '../scene/Scene'
import { lightAt, viewAt } from '../scene/view'
import { isLocked, prefersStill } from '../lib/scroll'

gsap.registerPlugin(ScrollTrigger, useGSAP)

/*
  The hero. Scrolling tilts the camera down out of a blue sky and walks it into
  a flower meadow while noon turns to golden hour and then to dusk.

  A finished picture of the first view is there at once. The moving scene fades
  in over it when its layers have loaded. Without WebGL the finished pictures
  cross-fade instead, and with reduced motion there is one still of the evening.
*/

/** Everything has settled at this point of the scroll, and holds while the page moves on. */
const SETTLE = 0.86

type Props = {
  opening: ReactNode
  closing: ReactNode
  /** Told the time of day while it changes: 0 is noon, 1 golden hour, 2 dusk. */
  onLight: (light: number) => void
}

export function SkyScene({ opening, closing, onLight }: Props) {
  const root = useRef<HTMLElement>(null)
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
    const stage = el.querySelector<HTMLElement>('.sky__stage')!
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
    const stage = el.querySelector<HTMLElement>('.sky__stage')!
    let visible = true
    let stopped = false
    let resizing = 0
    let s: Scene | null = null

    const giveUp = () => {
      el.classList.remove('is-live')
      setFlat(true)
    }
    const show = async () => {
      el.classList.remove('is-live')
      placeStills.current()
      if ((await s!.load()) && !stopped) el.classList.add('is-live')
    }
    // Rests while it is off screen or behind a panel.
    const tick = (time: number, delta: number) => {
      if (visible && !isLocked()) s!.frame(time, delta)
    }
    const io = new IntersectionObserver((entries) => (visible = entries[entries.length - 1].isIntersecting))
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizing)
      resizing = window.setTimeout(() => {
        s!.resize()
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
        await show()
        if (stopped) return
        gsap.ticker.add(tick)
        io.observe(stage)
        ro.observe(stage)
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) stage.addEventListener('pointermove', look)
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
      io.disconnect()
      ro.disconnect()
      stage.removeEventListener('pointermove', look)
      s?.dispose()
      scene.current = null
    }
  }, [])

  useGSAP(
    () => {
      const el = root.current!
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
                if (!el.classList.contains('is-live')) placeStills.current()
                setPhase(self.progress > at(0.7))
              },
            },
          })
          .to('.sky__cue', { opacity: 0, duration: at(0.05) }, 0)
          .to([open, '.sky__shade--open'], { opacity: 0, duration: at(0.13) }, at(0.12))
          .to(open, { y: -40, duration: at(0.13) }, at(0.12))
          .fromTo([close, '.sky__shade--close'], { opacity: 0 }, { opacity: 1, duration: at(0.13) }, at(0.72))
          .fromTo(close, { y: 40 }, { y: 0, duration: at(0.13) }, at(0.72))
          .to('.sky__fade', { opacity: 1, duration: at(0.12) }, at(0.88))
          // Nothing moves in the last stretch: the finished scene holds while the page moves on.
          .set({}, {}, 1)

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
    <section className="sky" ref={root} aria-label="Find tonight's anime">
      <div className="sky__stage">
        {still ? (
          <img className="sky__evening" src={stillFor('golden')} alt="" />
        ) : (
          <>
            <img className="sky__still" src={stillFor('noon')} alt="" fetchPriority="high" />
            {flat && (
              <>
                <img className="sky__still" src={stillFor('golden')} alt="" />
                <img className="sky__still" src={stillFor('dusk')} alt="" />
              </>
            )}
            <canvas className="sky__live" ref={canvas} aria-hidden="true" />
          </>
        )}
        <div className="sky__shade sky__shade--open" aria-hidden="true" />
        <div className="sky__shade sky__shade--close" aria-hidden="true" />
        <div className="sky__fade" aria-hidden="true" />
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
  )
}
