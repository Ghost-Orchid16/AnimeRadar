import { useRef, useState, type CSSProperties } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { longestWord } from '../data/catalogue'
import { usePitch } from '../data/pitches'
import { summary } from '../data/steps'
import { useLists } from '../lib/lists'
import { isBlank, type Answers, type Match } from '../lib/match'
import { prefersStill } from '../lib/scroll'
import { Facts, MarkButtons, Meter, Moods, Poster, TitleButton } from './ShowBits'

gsap.registerPlugin(useGSAP)

type Props = { answers: Answers; matches: Match[]; onChange: () => void; onRestart: () => void }

const FIRST = 11 // one big, two beside it, then rows of four
const MORE = 12

function MatchCard({ match: { show, percent, why }, side }: { match: Match; side?: boolean }) {
  return (
    <li className={`card glass${side ? ' card--side' : ''}`}>
      <Poster show={show} className="poster--card" />
      <div className="card__body">
        <h3 className="card__title">
          <TitleButton show={show} />
        </h3>
        <Facts show={show} />
        {percent !== null && <Meter value={percent} size="sm" />}
        <p className="card__why">{why}</p>
      </div>
      <MarkButtons show={show} size="compact" />
    </li>
  )
}

export function Matches({ answers, matches, onChange, onRestart }: Props) {
  const root = useRef<HTMLElement>(null)
  const lists = useLists()
  const [shown, setShown] = useState(FIRST)

  // Seen and turned-down shows step aside, and the next match takes their place.
  const open = matches.filter((m) => !['seen', 'no'].includes(lists[m.show.id]?.mark ?? ''))
  const [best, ...rest] = open.slice(0, shown)
  const pitch = usePitch(best?.show.id)
  const blank = isBlank(answers)
  const asked = summary(answers)
  const loose = !blank && best && best.percent !== null && best.percent < 60

  // The big poster leans toward the pointer.
  useGSAP(
    (_, contextSafe) => {
      const poster = root.current!.querySelector<HTMLElement>('.match .poster')
      if (!poster || prefersStill() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
      gsap.set(poster, { transformPerspective: 900 })
      const rx = gsap.quickTo(poster, 'rotationX', { duration: 0.6, ease: 'power3.out' })
      const ry = gsap.quickTo(poster, 'rotationY', { duration: 0.6, ease: 'power3.out' })
      const move = contextSafe!((e: PointerEvent) => {
        const r = poster.getBoundingClientRect()
        ry(((e.clientX - r.left) / r.width - 0.5) * 12)
        rx(-((e.clientY - r.top) / r.height - 0.5) * 12)
      })
      const leave = contextSafe!(() => {
        rx(0)
        ry(0)
      })
      poster.addEventListener('pointermove', move)
      poster.addEventListener('pointerleave', leave)
      return () => {
        poster.removeEventListener('pointermove', move)
        poster.removeEventListener('pointerleave', leave)
      }
    },
    { scope: root, dependencies: [best?.show.id], revertOnUpdate: true },
  )

  return (
    <section className="matches" id="matches" ref={root} aria-labelledby="matches-title">
      <div className="section-head">
        <div>
          <h2 className="section-title" id="matches-title" tabIndex={-1}>
            {blank ? 'A few of our favourites' : 'Your matches'}
          </h2>
          {asked.length > 0 && (
            <ul className="asked" aria-label="What you asked for">
              {asked.map((a) => (
                <li className="glass" key={a}>
                  {a}
                </li>
              ))}
            </ul>
          )}
          {blank && <p className="section-note">You skipped every question, so these are simply good places to begin.</p>}
          {loose && <p className="section-note">Nothing in the catalogue fits all of that. These come closest.</p>}
        </div>
        <div className="matches__change">
          <button className="btn btn--line glass" type="button" onClick={onChange}>
            Change my answers
          </button>
          <button className="btn btn--text" type="button" onClick={onRestart}>
            Start over
          </button>
        </div>
      </div>

      {best ? (
        <>
          <div className="matches__top">
            <article className="match glass" key={best.show.id}>
              <Poster show={best.show} className="poster--big" />
              <div className="match__body">
                <h3 className="match__title" style={{ '--word': longestWord(best.show.title) } as CSSProperties}>
                  <TitleButton show={best.show} />
                </h3>
                <Facts show={best.show} />
                {best.percent !== null && <Meter value={best.percent} />}
                <p className="match__pitch">{pitch}</p>
                <p className="match__why">{best.why}</p>
                <Moods moods={best.show.moods} />
              </div>
              <MarkButtons show={best.show} />
            </article>
            {rest.length > 0 && (
              <ul className="also" aria-label="Also a good fit">
                {rest.slice(0, 2).map((m) => (
                  <MatchCard key={m.show.id} match={m} side />
                ))}
              </ul>
            )}
          </div>
          {rest.length > 2 && (
            <ul className="cards" aria-label="More that fit">
              {rest.slice(2).map((m) => (
                <MatchCard key={m.show.id} match={m} />
              ))}
            </ul>
          )}
          {open.length > shown && (
            <button className="btn btn--line matches__more glass" type="button" onClick={() => setShown((n) => n + MORE)}>
              Show more
            </button>
          )}
        </>
      ) : (
        <p className="section-note">
          You’ve been through everything that fits. Change an answer or two and there’ll be more.
        </p>
      )}
    </section>
  )
}
