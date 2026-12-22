import { useEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Petals } from './Petals'
import { GEO, paintLandscape, type LayerKey } from '../scene/landscape'

gsap.registerPlugin(ScrollTrigger, useGSAP)

/*
  The hero. Scrolling brings the camera down out of the sky into a spring
  meadow while the afternoon turns to golden hour and then to a rose dusk.
  The painting is done once; the timeline only moves and fades layers.
*/

// The same filter recipe at every stop so GSAP can tween between them.
const GRADE = {
  day: 'brightness(1) saturate(1) sepia(0) hue-rotate(0deg)',
  golden: 'brightness(0.97) saturate(1.12) sepia(0.24) hue-rotate(-8deg)',
  dusk: 'brightness(0.64) saturate(0.88) sepia(0.04) hue-rotate(14deg)',
}
const CLOUD_GRADE = {
  day: 'brightness(1) saturate(1) hue-rotate(0deg)',
  dusk: 'brightness(0.82) saturate(0.92) hue-rotate(-10deg)',
}

const STARS = Array.from({ length: 64 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin((i + 1) * n * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  return { x: r(1) * 100, y: r(2) * 48, s: r(3) > 0.85 ? 2 : 1.2, o: 0.5 + r(4) * 0.5 }
})

const LAYERS: { key: LayerKey; className: string; top: number }[] = [
  { key: 'cloudsDay', className: 'layer layer--clouds layer--clouds-day', top: GEO.clouds.top },
  { key: 'cloudsSunset', className: 'layer layer--clouds layer--clouds-sunset', top: GEO.clouds.top },
  { key: 'mountains', className: 'layer layer--mountains grade', top: GEO.mountains.top },
  { key: 'hills', className: 'layer layer--hills grade', top: GEO.hills.top },
  { key: 'meadow', className: 'layer layer--meadow grade', top: GEO.meadow.top },
  { key: 'branch', className: 'layer layer--branch', top: GEO.branch.top },
]

type Props = { opening: ReactNode; closing: ReactNode }

export function SkyScene({ opening, closing }: Props) {
  const root = useRef<HTMLElement>(null)
  const canvases = useRef<Partial<Record<LayerKey, HTMLCanvasElement>>>({})

  // Paint at the screen's own size, and again if it changes for real.
  useEffect(() => {
    const el = root.current!
    const stage = el.querySelector<HTMLElement>('.sky__stage')!
    let lastW = 0
    let lastH = 0
    let timer = 0
    const paint = () => {
      const W = stage.clientWidth
      const H = stage.clientHeight
      if (lastH && Math.abs(W - lastW) < 2 && Math.abs(H - lastH) / lastH < 0.15) return
      lastW = W
      lastH = H
      const layers = canvases.current as Record<LayerKey, HTMLCanvasElement>
      for (const l of LAYERS) layers[l.key].style.top = `${l.top * H}px`
      paintLandscape(layers, W, H)
      el.classList.add('is-painted')
      ScrollTrigger.refresh()
    }
    paint()
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(paint, 220)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.clearTimeout(timer)
    }
  }, [])

  useGSAP(
    () => {
      const el = root.current!
      const stage = el.querySelector<HTMLElement>('.sky__stage')!
      const open = el.querySelector<HTMLElement>('.sky__copy--open')!
      const close = el.querySelector<HTMLElement>('.sky__copy--close')!
      const W = () => stage.clientWidth
      const H = () => stage.clientHeight

      const setPhase = (evening: boolean) => {
        const phase = evening ? 'evening' : 'day'
        if (el.dataset.phase === phase) return
        el.dataset.phase = phase
        open.toggleAttribute('inert', evening)
        close.toggleAttribute('inert', !evening)
      }

      const build = (scrollTrigger?: ScrollTrigger.Vars) => {
        const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger })
        tl.to('.layer--clouds', { y: () => GEO.clouds.endY * H(), x: () => -0.03 * W(), duration: 1 }, 0)
          .to('.layer--mountains', { y: () => GEO.mountains.endY * H(), duration: 1 }, 0)
          .to('.layer--hills', { y: () => GEO.hills.endY * H(), duration: 1 }, 0)
          .to('.layer--meadow', { y: () => GEO.meadow.endY * H(), duration: 1 }, 0)
          .to('.layer--branch', { y: () => -0.62 * H(), x: () => -0.06 * W(), duration: 0.46 }, 0)
          .fromTo(
            '.sun',
            { x: () => 0.8 * W(), y: () => 0.15 * H() },
            { x: () => 0.64 * W(), y: () => 0.78 * H(), duration: 0.96 },
            0,
          )
          // Afternoon into golden hour.
          .to('.sky__day', { opacity: 0, duration: 0.3 }, 0.3)
          .to('.sun__noon', { opacity: 0, duration: 0.3 }, 0.3)
          .to('.layer--clouds-sunset', { opacity: 1, duration: 0.32 }, 0.28)
          .fromTo('.grade', { filter: GRADE.day }, { filter: GRADE.golden, duration: 0.32 }, 0.3)
          // Golden hour into dusk.
          .to('.sky__dusk', { opacity: 1, duration: 0.26 }, 0.66)
          .fromTo('.grade', { filter: GRADE.golden }, { filter: GRADE.dusk, duration: 0.26, immediateRender: false }, 0.66)
          .fromTo('.layer--clouds', { filter: CLOUD_GRADE.day }, { filter: CLOUD_GRADE.dusk, duration: 0.26, immediateRender: false }, 0.66)
          .to('.sun__gold', { opacity: 0.25, duration: 0.2 }, 0.8)
          .to('.sky__stars', { opacity: 1, duration: 0.14 }, 0.84)
          .to('.sky__fade', { opacity: 1, duration: 0.1 }, 0.9)
          // The words change with the light.
          .to('.sky__cue', { opacity: 0, duration: 0.05 }, 0)
          .to(open, { opacity: 0, y: -40, duration: 0.13 }, 0.12)
          .fromTo(close, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.13 }, 0.72)
        return tl
      }

      const mm = gsap.matchMedia()

      mm.add('(prefers-reduced-motion: reduce)', () => {
        // One still frame of late afternoon; both blocks of copy stay readable.
        el.dataset.phase = 'still'
        build().progress(0.4).pause()
        gsap.set([open, close], { clearProps: 'all' })
      })

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        setPhase(false)
        build({
          trigger: el,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => setPhase(self.progress > 0.7),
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

  return (
    <section className="sky" ref={root} aria-label="Find tonight's anime">
      <div className="sky__stage">
        <div className="sky__gradient sky__golden" />
        <div className="sky__gradient sky__day" />
        <div className="sky__gradient sky__dusk" />
        <div className="sky__stars" aria-hidden="true">
          {STARS.map((s, i) => (
            <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, opacity: s.o }} />
          ))}
        </div>
        <div className="sun" aria-hidden="true">
          <div className="sun__gold" />
          <div className="sun__noon" />
        </div>
        {LAYERS.map((l) => (
          <canvas
            key={l.key}
            className={l.className}
            aria-hidden="true"
            ref={(node) => {
              if (node) canvases.current[l.key] = node
            }}
          />
        ))}
        <Petals count={46} />
        <div className="sky__fade" aria-hidden="true" />
        <div className="sky__copy sky__copy--open">{opening}</div>
        <div className="sky__copy sky__copy--close">{closing}</div>
        <p className="sky__cue" aria-hidden="true">
          Scroll, and watch the sky change
        </p>
      </div>
    </section>
  )
}
