import { useEffect, useRef, type ReactNode } from 'react'

/*
  A painted anime background in flat cel bands. Scrolling through the
  section drives one value, --p (0 to 1), and CSS turns that into the
  scene: the sun sets, a train crosses, windows light up, stars come out.
*/

// Deterministic pseudo-random so the skyline is the same on every load.
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

type Building = { x: number; w: number; h: number; windows: { x: number; y: number; t: number }[] }

const HORIZON = 742

const buildings: Building[] = (() => {
  const out: Building[] = []
  let x = -20
  let i = 0
  while (x < 1640) {
    const w = 38 + Math.floor(rand(i) * 70)
    const h = 40 + Math.floor(rand(i + 100) * (rand(i + 7) > 0.82 ? 210 : 110))
    const windows: Building['windows'] = []
    for (let wy = HORIZON - h + 12; wy < HORIZON - 14; wy += 14) {
      for (let wx = x + 7; wx < x + w - 9; wx += 11) {
        const k = wx * 7 + wy * 13
        if (rand(k) > 0.62) windows.push({ x: wx, y: wy, t: 0.3 + rand(k + 3) * 0.55 })
      }
    }
    out.push({ x, w, h, windows })
    x += w + (rand(i + 50) > 0.7 ? 6 : 0)
    i++
  }
  return out
})()

const stars = Array.from({ length: 70 }, (_, i) => ({
  x: rand(i + 400) * 1600,
  y: rand(i + 800) * 430,
  r: rand(i + 900) > 0.9 ? 2.2 : 1.2,
  t: 0.45 + rand(i + 1000) * 0.4,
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

function Cloud({ x, y, s, className }: { x: number; y: number; s: number; className: string }) {
  // Cumulus: a shadowed base, then the lit crown drawn over it up and to the left.
  const base = [
    [0, 40, 70],
    [80, 20, 90],
    [175, 34, 78],
    [250, 52, 58],
    [-60, 60, 50],
  ]
  const crown = [
    [60, -20, 70],
    [130, -48, 66],
    [190, -6, 56],
    [20, 18, 52],
  ]
  return (
    <g className={className} transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="cloud__shade">
        {base.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} />
        ))}
        <rect x={-110} y={60} width={420} height={50} />
      </g>
      <g className="cloud__lit">
        {crown.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx - 8} cy={cy - 6} r={r} />
        ))}
      </g>
    </g>
  )
}

function Train() {
  const cars = 7
  return (
    <g className="train">
      {Array.from({ length: cars }, (_, c) => {
        const x = c * 214
        return (
          <g key={c}>
            <rect className="train__body" x={x} y={0} width={206} height={34} rx={3} />
            <rect className="train__stripe" x={x} y={24} width={206} height={4} />
            {Array.from({ length: 8 }, (_, w) => (
              <rect key={w} className="train__window" x={x + 14 + w * 23} y={7} width={15} height={11} />
            ))}
            <line className="train__pole" x1={x + 100} y1={0} x2={x + 118} y2={-14} />
          </g>
        )
      })}
    </g>
  )
}

function PowerLines() {
  // Two poles on the right; the wires run off the edge, leaving the sky on the left clear.
  return (
    <g className="poles">
      <rect x={1172} y={330} width={14} height={560} />
      <rect x={1124} y={360} width={110} height={8} />
      <rect x={1136} y={400} width={86} height={7} />
      <rect x={1502} y={300} width={16} height={600} />
      <rect x={1446} y={330} width={128} height={9} />
      <rect x={1462} y={374} width={96} height={8} />
      {[
        [1128, 364, 1450, 334, 40],
        [1230, 364, 1570, 334, 50],
        [1140, 404, 1466, 378, 36],
        [1218, 404, 1554, 378, 44],
        [880, 470, 1128, 364, 20],
        [900, 500, 1140, 404, 16],
        [1570, 334, 1700, 360, 20],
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

type Props = { opening: ReactNode; closing: ReactNode }

export function DuskScene({ opening, closing }: Props) {
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    const update = () => {
      frame = 0
      if (reduce.matches) {
        // No scrubbing: show the dusk frame with both copy blocks stacked.
        el.style.setProperty('--p', '0.12')
        el.dataset.phase = 'still'
        el.querySelectorAll('.dusk__copy').forEach((c) => c.removeAttribute('inert'))
        return
      }
      const rect = el.getBoundingClientRect()
      const travel = rect.height - window.innerHeight
      const p = Math.min(1, Math.max(0, -rect.top / Math.max(1, travel)))
      el.style.setProperty('--p', p.toFixed(4))
      setPhase(p > 0.62 ? 'night' : 'dusk')
    }
    // Only the visible copy block can take focus or clicks.
    const setPhase = (phase: 'dusk' | 'night') => {
      if (el.dataset.phase === phase) return
      el.dataset.phase = phase
      el.querySelector('.dusk__copy--open')?.toggleAttribute('inert', phase === 'night')
      el.querySelector('.dusk__copy--close')?.toggleAttribute('inert', phase === 'dusk')
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    reduce.addEventListener('change', update)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      reduce.removeEventListener('change', update)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <section className="dusk" ref={sectionRef} aria-label="Find tonight's anime">
      <div className="dusk__stage">
        <svg
          className="dusk__art"
          viewBox="0 0 1600 1000"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
          focusable="false"
        >
          {skyBands.map(([y, h], i) => (
            <rect key={i} className={`sky sky--${i}`} x={0} y={y} width={1600} height={h} />
          ))}

          <g className="stars">
            {stars.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} style={{ ['--t' as string]: s.t }} />
            ))}
          </g>

          <g className="sun">
            <circle cx={1090} cy={600} r={74} />
          </g>

          <Cloud x={1010} y={330} s={1.1} className="cloud cloud--far" />
          <Cloud x={1250} y={185} s={0.7} className="cloud cloud--near" />
          <Cloud x={1500} y={250} s={0.5} className="cloud cloud--small" />

          <g className="city">
            {buildings.map((b, i) => (
              <g key={i}>
                <rect className="city__block" x={b.x} y={HORIZON - b.h} width={b.w} height={b.h + 4} />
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
            ))}
          </g>

          <path className="bank" d="M0 738 L1600 738 L1600 1000 L0 1000 Z" />
          <rect className="rail" x={0} y={757} width={1600} height={5} />
          <g className="train-wrap" transform="translate(0 722)">
            <Train />
          </g>

          <path
            className="field"
            d="M0 850 C 300 820, 520 860, 820 842 S 1340 818, 1600 846 L1600 1000 L0 1000 Z"
          />
          <PowerLines />
          <path
            className="grass"
            d="M0 930 C 240 900, 420 940, 700 916 S 1240 900, 1600 924 L1600 1000 L0 1000 Z"
          />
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
