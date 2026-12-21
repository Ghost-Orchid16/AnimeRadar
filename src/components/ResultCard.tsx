import { useRef } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'

export type CardShow = {
  title: string
  poster: string
  year: number
  episodes: number | null
  studio: string
  score: number
  pitch: string
  moods: string[]
}

type Props = { show: CardShow; match: number; why: string }

export function ResultCard({ show, match, why }: Props) {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const num = root.current!.querySelector('.match__num')!
        const counter = { v: 0 }
        const tl = gsap.timeline({
          scrollTrigger: { trigger: root.current, start: 'top 75%', once: true },
        })
        tl.from('.match__poster-wrap', { y: 40, opacity: 0, duration: 0.9, ease: 'expo.out' })
          .to(
            counter,
            {
              v: match,
              duration: 1.2,
              ease: 'expo.out',
              onUpdate: () => {
                num.textContent = String(Math.round(counter.v))
              },
            },
            0.15,
          )
          .from('.match__moods li', { y: 10, opacity: 0, stagger: 0.06, duration: 0.5, ease: 'power3.out' }, 0.4)

        // The poster leans toward the pointer, like a card picked up off a table.
        const wrap = root.current!.querySelector<HTMLElement>('.match__poster-wrap')!
        gsap.set(wrap, { transformPerspective: 800 })
        const rx = gsap.quickTo(wrap, 'rotationX', { duration: 0.5, ease: 'power3.out' })
        const ry = gsap.quickTo(wrap, 'rotationY', { duration: 0.5, ease: 'power3.out' })
        const move = (e: PointerEvent) => {
          const r = wrap.getBoundingClientRect()
          ry(((e.clientX - r.left) / r.width - 0.5) * 14)
          rx(-((e.clientY - r.top) / r.height - 0.5) * 14)
        }
        const leave = () => {
          rx(0)
          ry(0)
        }
        wrap.addEventListener('pointermove', move)
        wrap.addEventListener('pointerleave', leave)
        return () => {
          wrap.removeEventListener('pointermove', move)
          wrap.removeEventListener('pointerleave', leave)
        }
      })
      return () => mm.revert()
    },
    { scope: root },
  )

  return (
    <article className="match" ref={root}>
      <div className="match__poster-wrap">
        <img
          className="match__poster"
          src={show.poster}
          alt={`${show.title} poster`}
          loading="lazy"
          width={225}
          height={327}
        />
      </div>
      <div className="match__body">
        <div className="match__head">
          <h3 className="match__title">{show.title}</h3>
          <p className="match__score" aria-label={`${match}% match`}>
            <span className="match__num" aria-hidden="true">
              {match}
            </span>
            <span className="match__unit" aria-hidden="true">
              % match
            </span>
          </p>
        </div>
        <ul className="match__facts" aria-label="Details">
          <li>{show.year}</li>
          <li>{show.episodes} episodes</li>
          <li>{show.studio}</li>
          <li>MAL {show.score.toFixed(2)}</li>
        </ul>
        <p className="match__pitch">{show.pitch}</p>
        <p className="match__why">
          <strong>Why it fits you.</strong> {why}
        </p>
        <ul className="match__moods" aria-label="Moods">
          {show.moods.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        <div className="match__actions">
          <button className="btn btn--sun">Save to watchlist</button>
          <button className="btn btn--line">Seen it</button>
          <button className="btn btn--text">Not for me</button>
        </div>
      </div>
    </article>
  )
}
