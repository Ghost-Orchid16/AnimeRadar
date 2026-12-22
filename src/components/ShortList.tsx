import { useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { alsoGood, featured, moodColour, type Show } from '../data/sample'
import { BookmarkIcon, CheckIcon, CloseIcon } from './Icons'

gsap.registerPlugin(ScrollTrigger, useGSAP)

function Facts({ show }: { show: Show }) {
  return (
    <ul className="facts" aria-label="Details">
      <li>{show.year}</li>
      <li>{show.episodes ? `${show.episodes} episodes` : 'Film'}</li>
      <li>{show.studio}</li>
    </ul>
  )
}

/** The match, drawn like a player's progress line: a fill and a dot. */
function Meter({ value, size = 'md' }: { value: number; size?: 'md' | 'sm' }) {
  return (
    <div className={`meter meter--${size}`} style={{ ['--value' as string]: value / 100 }}>
      <p className="meter__label">
        <span className="meter__num">{value}%</span> match
      </p>
      <div className="meter__track" aria-hidden="true">
        <span className="meter__fill" />
        <span className="meter__dot" />
      </div>
    </div>
  )
}

function Moods({ show }: { show: Show }) {
  return (
    <ul className="moods" aria-label="Moods">
      {show.moods.map((m) => (
        <li key={m} style={{ ['--mood' as string]: moodColour(m) }}>
          {m}
        </li>
      ))}
    </ul>
  )
}

export function ShortList() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // Meters fill as they come into view.
        gsap.utils.toArray<HTMLElement>('.meter').forEach((m) => {
          gsap.fromTo(
            m,
            { '--shown': 0 },
            {
              '--shown': 1,
              duration: 1.4,
              ease: 'expo.out',
              scrollTrigger: { trigger: m, start: 'top 85%', once: true },
            },
          )
        })
        // The featured poster leans toward the pointer.
        const poster = root.current!.querySelector<HTMLElement>('.match__poster')!
        gsap.set(poster, { transformPerspective: 900 })
        const rx = gsap.quickTo(poster, 'rotationX', { duration: 0.6, ease: 'power3.out' })
        const ry = gsap.quickTo(poster, 'rotationY', { duration: 0.6, ease: 'power3.out' })
        const move = (e: PointerEvent) => {
          const r = poster.getBoundingClientRect()
          ry(((e.clientX - r.left) / r.width - 0.5) * 12)
          rx(-((e.clientY - r.top) / r.height - 0.5) * 12)
        }
        const leave = () => {
          rx(0)
          ry(0)
        }
        poster.addEventListener('pointermove', move)
        poster.addEventListener('pointerleave', leave)
        return () => {
          poster.removeEventListener('pointermove', move)
          poster.removeEventListener('pointerleave', leave)
        }
      })
      return () => mm.revert()
    },
    { scope: root },
  )

  const { show } = featured

  return (
    <section className="shortlist" ref={root} aria-labelledby="shortlist-title">
      <div className="section-head">
        <h2 className="section-title" id="shortlist-title">
          Your short list
        </h2>
        <p className="section-note">Sample results for “mind-bending, emotional, a slow start is fine”.</p>
      </div>

      <div className="shortlist__grid">
        <article className="match">
          <img
            className="match__poster"
            src={show.poster}
            alt={`${show.title} poster`}
            width={225}
            height={327}
            loading="lazy"
          />
          <div className="match__body">
            <h3 className="match__title">{show.title}</h3>
            <Facts show={show} />
            <Meter value={featured.match} />
            <p className="match__pitch">{featured.pitch}</p>
            <p className="match__why">{featured.why}</p>
            <Moods show={show} />
            <div className="match__actions">
              <button className="btn btn--pink" type="button">
                <BookmarkIcon />
                Save to watchlist
              </button>
              <button className="btn btn--line" type="button">
                <CheckIcon />
                Seen it
              </button>
              <button className="btn btn--quiet" type="button">
                <CloseIcon />
                Not for me
              </button>
            </div>
          </div>
        </article>

        <ul className="also" aria-label="Also a good fit">
          {alsoGood.map((a) => (
            <li className="also__item" key={a.show.title}>
              <img className="also__poster" src={a.show.poster} alt="" width={96} height={140} loading="lazy" />
              <div className="also__body">
                <h3 className="also__title">{a.show.title}</h3>
                <Facts show={a.show} />
                <Meter value={a.match} size="sm" />
                <p className="also__why">{a.why}</p>
              </div>
              <button className="also__save" type="button" aria-label={`Save ${a.show.title} to watchlist`}>
                <BookmarkIcon />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
