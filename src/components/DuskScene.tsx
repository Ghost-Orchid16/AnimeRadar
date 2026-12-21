import { useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(ScrollTrigger, useGSAP)

/*
  A painted anime background in flat cel bands, lit by a low sun on the right.
  One scrubbed GSAP timeline is the camera: layers slide at different speeds,
  the frame pushes in, the sun sets, a train crosses and the moon rises.
  Colour shifts read --p, the timeline's progress, straight from CSS.
*/

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

const HORIZON = 742
const SUN_X = 1090

type Building = { x: number; w: number; h: number; windows: { x: number; y: number; t: number }[] }

function skyline(seed: number, minH: number, varH: number, base: number, withWindows: boolean): Building[] {
  const out: Building[] = []
  let x = -60
  let i = 0
  while (x < 1900) {
    const w = 34 + Math.floor(rand(seed + i) * 74)
    const tall = rand(seed + i + 7) > 0.84
    const h = minH + Math.floor(rand(seed + i + 100) * (tall ? varH * 2 : varH))
    const windows: Building['windows'] = []
    if (withWindows) {
      for (let wy = base - h + 12; wy < base - 14; wy += 14) {
        for (let wx = x + 7; wx < x + w - 9; wx += 11) {
          const k = wx * 7 + wy * 13 + seed
          if (rand(k) > 0.62) windows.push({ x: wx, y: wy, t: 0.3 + rand(k + 3) * 0.52 })
        }
      }
    }
    out.push({ x, w, h, windows })
    x += w + (rand(seed + i + 50) > 0.7 ? 5 : 0)
    i++
  }
  return out
}

const farCity = skyline(300, 30, 70, HORIZON - 18, false)
const midCity = skyline(600, 26, 80, HORIZON - 6, false)
const nearCity = skyline(0, 34, 110, HORIZON, true)

const stars = Array.from({ length: 90 }, (_, i) => ({
  x: rand(i + 400) * 1600,
  y: rand(i + 800) * 470,
  r: rand(i + 900) > 0.9 ? 2.1 : 1.1,
  t: 0.45 + rand(i + 1000) * 0.4,
  twinkle: rand(i + 1200) > 0.82,
}))

// Cel bands, [top, height]: deep sky takes most of the frame, the warm bands hug the horizon.
const skyBands: [number, number][] = [
  [0, 336],
  [330, 106],
  [430, 96],
  [520, 76],
  [590, 66],
  [650, 56],
  [700, 46],
]

/** A cumulus outline: arcs over a list of crown points. */
function crown(points: [number, number][]) {
  let d = `M${points[0][0]} ${points[0][1]}`
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    const r = Math.hypot(x1 - x0, y1 - y0) * 0.6
    d += ` A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x1} ${y1}`
  }
  return d
}

const cumulusA: [number, number][] = [
  [0, 0], [34, -52], [108, -96], [196, -142], [286, -118], [356, -96], [432, -54], [500, 0],
]
const cumulusB: [number, number][] = [
  [0, 0], [40, -40], [110, -70], [180, -58], [240, -30], [280, 0],
]

function Cloud({ pts, x, y, s, className }: { pts: [number, number][]; x: number; y: number; s: number; className: string }) {
  const body0 = crown(pts)
  const w = pts[pts.length - 1][0]
  const body = `${body0} L${w} 18 L0 18 Z`
  return (
    <g className={className} transform={`translate(${x} ${y}) scale(${s})`}>
      <path className="cloud__shade" d={body} />
      {/* Lit crown, nudged toward the sun on the right. */}
      <path className="cloud__lit" d={body} transform={`translate(${w * 0.09} -16) scale(0.86 0.8)`} />
    </g>
  )
}

function City({ blocks, base, layer }: { blocks: Building[]; base: number; layer: string }) {
  return (
    <g className={`city city--${layer}`}>
      {blocks.map((b, i) => {
        // Rim light lands on the face that looks at the sun.
        const rimX = b.x + b.w / 2 < SUN_X ? b.x + b.w - 3 : b.x
        return (
          <g key={i}>
            <rect className="city__block" x={b.x} y={base - b.h} width={b.w} height={b.h + 30} />
            {layer !== 'far' && (
              <rect className="city__rim" x={rimX} y={base - b.h} width={3} height={b.h} />
            )}
            {b.windows.map((w, j) => (
              <rect
                key={j}
                className="city__window"
                x={w.x}
                y={w.y}
                width={5}
                height={6}
                style={{ ['--t' as string]: w.t }}
              />
            ))}
          </g>
        )
      })}
    </g>
  )
}

function Train() {
  const cars = 7
  return (
    <g className="train">
      {Array.from({ length: cars }, (_, c) => {
        const x = c * 214
        const lead = c === cars - 1
        return (
          <g key={c}>
            {lead ? (
              <path className="train__body" d={`M${x} 0 H${x + 176} Q${x + 208} 2 ${x + 210} 34 H${x} Z`} />
            ) : (
              <rect className="train__body" x={x} y={0} width={206} height={34} rx={3} />
            )}
            <rect className="train__stripe" x={x} y={24} width={lead ? 208 : 206} height={4} />
            {Array.from({ length: lead ? 7 : 8 }, (_, w) => (
              <rect key={w} className="train__window" x={x + 14 + w * 23} y={7} width={15} height={11} />
            ))}
            <path className="train__pole" d={`M${x + 96} 0 L${x + 112} -13 L${x + 124} -13`} />
          </g>
        )
      })}
    </g>
  )
}

function PowerLines() {
  return (
    <g className="poles">
      <rect x={1172} y={330} width={14} height={600} />
      <rect x={1124} y={360} width={110} height={8} />
      <rect x={1136} y={400} width={86} height={7} />
      <rect x={1502} y={300} width={16} height={640} />
      <rect x={1446} y={330} width={128} height={9} />
      <rect x={1462} y={374} width={96} height={8} />
      {[
        [1128, 364, 1450, 334, 40],
        [1230, 364, 1570, 334, 50],
        [1140, 404, 1466, 378, 36],
        [1218, 404, 1554, 378, 44],
        [860, 480, 1128, 364, 22],
        [880, 512, 1140, 404, 18],
        [1570, 334, 2000, 380, 30],
      ].map(([x1, y1, x2, y2, sag], i) => (
        <path
          key={i}
          className="wire"
          d={`M${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.max(y1, y2) + sag} ${x2} ${y2}`}
        />
      ))}
    </g>
  )
}

const grassPath = (() => {
  let d = 'M-80 1000 L-80 930'
  for (let x = -80; x <= 2100; x += 9) {
    const base = 934 - Math.sin(x / 210) * 12
    const tip = base - 10 - rand(x + 5) * 26
    d += ` L${x} ${base.toFixed(1)} L${(x + 4 + rand(x) * 3).toFixed(1)} ${tip.toFixed(1)}`
  }
  return d + ' L2100 1000 Z'
})()

function Birds() {
  const flock: [number, number, number][] = [
    [0, 0, 1], [26, -12, 0.8], [48, 6, 0.9], [70, -20, 0.7], [92, -4, 0.75],
  ]
  return (
    <g className="birds">
      {flock.map(([x, y, s], i) => (
        <path
          key={i}
          className="bird"
          d="M-8 0 Q -4 -5 0 0 Q 4 -5 8 0"
          transform={`translate(${x} ${y}) scale(${s})`}
        />
      ))}
    </g>
  )
}

type Props = { opening: ReactNode; closing: ReactNode }

export function DuskScene({ opening, closing }: Props) {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const el = root.current!
      const open = el.querySelector('.dusk__copy--open')!
      const close = el.querySelector('.dusk__copy--close')!

      const mm = gsap.matchMedia()

      mm.add('(prefers-reduced-motion: reduce)', () => {
        el.style.setProperty('--p', '0.12')
        el.dataset.phase = 'still'
      })

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const state = { p: 0 }
        const setPhase = (night: boolean) => {
          const phase = night ? 'night' : 'dusk'
          if (el.dataset.phase === phase) return
          el.dataset.phase = phase
          open.toggleAttribute('inert', night)
          close.toggleAttribute('inert', !night)
        }
        setPhase(false)

        // The opening lines rise into place once, on load.
        gsap.from('.dusk__line > span', {
          yPercent: 105,
          duration: 1.1,
          ease: 'expo.out',
          stagger: 0.09,
          delay: 0.15,
        })
        gsap.from('.dusk__lede, .dusk__actions', {
          y: 18,
          opacity: 0,
          duration: 0.9,
          ease: 'power3.out',
          stagger: 0.08,
          delay: 0.45,
        })

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: el,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 1.1,
          },
        })

        tl.to(
          state,
          {
            p: 1,
            duration: 1,
            onUpdate: () => {
              el.style.setProperty('--p', state.p.toFixed(4))
              setPhase(state.p > 0.6)
            },
          },
          0,
        )
          // Camera: a slow push-in, with each depth sliding at its own speed.
          .to('.camera', { scale: 1.07, svgOrigin: '800 1000', duration: 1 }, 0)
          .to('.city--far', { x: -24, duration: 1 }, 0)
          .to('.city--mid', { x: -60, duration: 1 }, 0)
          .to('.city--near, .bank, .rail', { x: -110, duration: 1 }, 0)
          .to('.field', { x: -160, duration: 1 }, 0)
          .to('.poles, .grass', { x: -260, duration: 1 }, 0)
          .to('.cloud--far', { x: -130, duration: 1 }, 0)
          .to('.cloud--near', { x: -280, y: 20, duration: 1 }, 0)
          .to('.cloud--small', { x: -200, duration: 1 }, 0)
          .to('.sun', { y: 320, duration: 0.8 }, 0)
          .fromTo('.birds', { x: -160, y: 300 }, { x: 1760, y: 210, duration: 0.42 }, 0.04)
          .fromTo('.train', { x: -1600 }, { x: 1720, duration: 0.72 }, 0.14)
          .fromTo('.moon', { y: 170, opacity: 0 }, { y: 0, opacity: 1, duration: 0.36 }, 0.56)
          .to(open, { opacity: 0, y: -48, duration: 0.14 }, 0.14)
          .fromTo(close, { opacity: 0, y: 48 }, { opacity: 1, y: 0, duration: 0.14 }, 0.62)
          .to('.dusk__cue', { opacity: 0, duration: 0.06 }, 0)
      })

      return () => mm.revert()
    },
    { scope: root },
  )

  return (
    <section className="dusk" ref={root} aria-label="Find tonight's anime">
      <div className="dusk__stage">
        <svg
          className="dusk__art"
          viewBox="0 0 1600 1000"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
          focusable="false"
        >
          <g className="camera">
            {skyBands.map(([y, h], i) => (
              <rect key={i} className={`sky sky--${i}`} x={-100} y={y} width={1800} height={h} />
            ))}

            <g className="stars">
              {stars.map((s, i) => (
                <circle
                  key={i}
                  className={s.twinkle ? 'star star--twinkle' : 'star'}
                  cx={s.x}
                  cy={s.y}
                  r={s.r}
                  style={{ ['--t' as string]: s.t, animationDelay: `${(i % 7) * 0.6}s` }}
                />
              ))}
            </g>

            <g className="moon">
              <circle className="moon__disc" cx={1290} cy={150} r={30} />
              <circle className="sky--0 moon__cut" cx={1303} cy={141} r={27} />
            </g>

            <g className="sun">
              <circle className="sun__halo" cx={SUN_X} cy={600} r={108} />
              <circle className="sun__disc" cx={SUN_X} cy={600} r={74} />
            </g>

            <Cloud pts={cumulusA} x={830} y={400} s={1.15} className="cloud cloud--far" />
            <Cloud pts={cumulusB} x={1200} y={200} s={0.95} className="cloud cloud--near" />
            <Cloud pts={cumulusB} x={1460} y={300} s={0.6} className="cloud cloud--small" />

            <Birds />

            <City blocks={farCity} base={HORIZON - 18} layer="far" />
            <City blocks={midCity} base={HORIZON - 6} layer="mid" />
            <City blocks={nearCity} base={HORIZON} layer="near" />

            <path className="bank" d="M-200 738 L2000 738 L2000 1000 L-200 1000 Z" />
            <rect className="rail" x={-200} y={757} width={2000} height={5} />
            <g transform="translate(0 722)">
              <Train />
            </g>

            <path
              className="field"
              d="M-200 850 C 300 820, 520 860, 820 842 S 1340 818, 2100 846 L2100 1000 L-200 1000 Z"
            />
            <PowerLines />
            <path className="grass" d={grassPath} />
          </g>
        </svg>

        <div className="dusk__copy dusk__copy--open">{opening}</div>
        <div className="dusk__copy dusk__copy--close">{closing}</div>
        <p className="dusk__cue" aria-hidden="true">
          Keep scrolling. The lights come on.
        </p>
      </div>
    </section>
  )
}
