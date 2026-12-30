import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Petals } from './Petals'
import { Glass } from '../scene/Glass'
import { stillFor, TIMES, type Box, type Shot } from '../scene/Landscape'
import painting from '../scene/painting.json'
import { Scene } from '../scene/Scene'
import { lightAt, viewAt } from '../scene/view'
import { isPopping } from '../hooks/usePopOut'
import { afterOpening, inView, showSite, uncovered } from '../lib/loading'
import { isLocked, prefersSolid, prefersStill } from '../lib/scroll'

gsap.registerPlugin(ScrollTrigger, useGSAP)

/*
  The hero. Scrolling tilts the camera down out of a blue sky and walks it into
  a flower meadow while noon turns to golden hour and then to dusk. The scene
  then stays behind the rest of the page, looking up into the first stars, and
  the pieces of glass that lie over it bend it at their edges.

  A finished picture of the first view is there at once. The moving scene fades
  in over it when its layers have loaded. Without WebGL the finished pictures
  cross-fade instead, and with reduced motion there is one still of the evening.
  In both cases, and until the glass is ready, the browser's own blur is the glass.
*/

/** Everything has settled at this point of the scroll, and holds while the page moves on. */
const SETTLE = 0.915

type Props = {
  opening: ReactNode
  closing: ReactNode
  /** Where the glass is drawn: a canvas in a box as large as the page. */
  panes: RefObject<HTMLCanvasElement | null>
  /** Told the time of day while it changes: 0 is noon, 1 golden hour, 2 dusk. */
  onLight: (light: number) => void
}

export function SkyScene({ opening, closing, panes, onLight }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const progress = useRef(0)
  const placeStills = useRef<() => void>(() => {})
  const [flat, setFlat] = useState(false)
  const [late, setLate] = useState(false) // the page was opened further down, before the scene could run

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
      el.querySelectorAll<HTMLElement>('.sky__still').forEach((img) => {
        img.style.transform = `translate(${-v.x * s}px, ${(painting.top - v.y) * s}px) scale(${s})`
        img.style.opacity = String(Math.min(1, Math.max(0, light + 1 - Number(img.dataset.time))))
      })
      if (light > 1) setLate(true)
    }
    placeStills.current()
    const again = () => placeStills.current()
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [flat, late])

  useEffect(() => {
    const el = root.current!
    if (prefersStill()) {
      showSite(el.querySelector<HTMLImageElement>('.sky__evening')!)
      return
    }
    let settled = () => {}
    showSite(el.querySelector<HTMLImageElement>('.sky__still')!, new Promise((resolve) => (settled = resolve)))
    const stage = el.querySelector<HTMLElement>('.scenery')!
    const open = el.querySelector<HTMLElement>('.sky__copy--open')!
    const close = el.querySelector<HTMLElement>('.sky__copy--close')!
    const evening = document.querySelector<HTMLElement>('.evening')!
    const page = document.documentElement
    let stopped = false
    let resizing = 0
    let glazing = 0
    let s: Scene | null = null
    let glass: Glass | null = null
    let shot: Shot | null = null
    let glassY = 0

    const dull = () => {
      page.classList.remove('has-lens')
      glass?.dispose()
      glass = null
    }
    const giveUp = () => {
      page.classList.remove('is-live')
      dull() // it has nothing left to follow
      setFlat(true)
      settled()
    }
    const show = async () => {
      page.classList.remove('is-live', 'has-lens')
      placeStills.current()
      const loaded = await s!.load()
      await afterOpening()
      if (!loaded || stopped) return
      draw(gsap.ticker.time, 0) // or it would fade in empty
      page.classList.add('is-live')
    }
    // The glass comes once the page has settled. It is a second painter with pictures of its own, and nobody needs it at the top of the page.
    const glaze = async () => {
      if (prefersSolid()) return
      try {
        glass ??= new Glass(panes.current!, stage, dull)
        await glass.load()
      } catch (err) {
        console.warn('The glass could not be drawn, so the browser blurs what is behind it instead.', err)
        if (!stopped) dull()
      }
    }
    const drawGlass = (shot: Shot) => {
      glassY = window.scrollY
      if (glass) page.classList.toggle('has-lens', glass.draw(shot, s!.density, s!.parts))
    }
    const draw = (time: number, delta: number) => {
      const { top } = evening.getBoundingClientRect()
      const { scrollY, innerHeight } = window
      const left = page.scrollHeight - scrollY - innerHeight
      s!.setPage(Math.min(1, Math.max(0, 1 - top / innerHeight)), top < 0 ? top / (top - left) : 0, scrollY)
      const next = s!.frame(time, delta)
      if (next) shot = next
      if (shot && (next || isPopping() || scrollY !== glassY)) drawGlass(shot)
    }
    // Rests while a panel is open.
    const tick = (time: number, delta: number) => {
      if (!isLocked()) draw(time, delta)
      else if (shot && isPopping()) drawGlass(shot)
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
        glass?.refit()
        placeWords()
        draw(gsap.ticker.time, 0) // at once, even behind a panel: a new size leaves the canvas empty
        if (s!.outgrown) show().then(glaze).catch(giveUp)
      }, 120)
    })
    // Marking a show in a panel can move the cards behind it, and their glass goes with them.
    const moved = new ResizeObserver(() => {
      if (shot && isLocked()) drawGlass(shot)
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
        settled()
        ro.observe(stage)
        moved.observe(evening)
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) window.addEventListener('pointermove', look)
        await uncovered // until then one picture is enough
        if (stopped) return
        gsap.ticker.add(tick)
        glazing = window.setTimeout(glaze, 1500)
      } catch (err) {
        console.warn('The moving scene could not start, so the still pictures stay.', err)
        if (!stopped) giveUp()
      }
    }, 80)

    return () => {
      stopped = true
      window.clearTimeout(starting)
      window.clearTimeout(resizing)
      window.clearTimeout(glazing)
      gsap.ticker.remove(tick)
      ro.disconnect()
      moved.disconnect()
      window.removeEventListener('pointermove', look)
      page.classList.remove('is-live')
      dull()
      s?.dispose()
      s = scene.current = null
    }
  }, [panes])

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

        // Once, on load: the view settles as the loading screen opens, and the title rises into place.
        const arrive = gsap
          .timeline({ paused: true, defaults: { lazy: false } }) // or GSAP can forget where they start, and the words show at once
          .fromTo('.scenery', { scale: 1.14 }, { scale: 1, duration: 2.8, ease: 'power3.out', clearProps: 'transform' }, 0.5)
          .from('.sky__title .line > span', { yPercent: 135, duration: 1.2, ease: 'expo.out', stagger: 0.1 }, 1.55)
          .from('.sky__lede, .sky__actions, .sky__kana', { y: 16, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.08 }, 1.95)
        inView.then(() => arrive.play())
      })

      return () => mm.revert()
    },
    { scope: root },
  )

  const still = prefersStill()

  return (
    <div className="scene" ref={root}>
      <div className="scenery" aria-hidden="true">
        {still ? (
          <img className="scenery__dusk" src={stillFor('dusk')} alt="" />
        ) : (
          TIMES.map(
            (time, i) =>
              (i === 0 || flat || (late && time === 'dusk')) && (
                <img className="sky__still" key={time} data-time={i} src={stillFor(time)} alt="" fetchPriority={i ? 'auto' : 'high'} />
              ),
          )
        )}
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
