import { useEffect, useRef, useState } from 'react'
import { shows, type Card } from '../data/catalogue'
import { entryById, useExtras } from '../data/extras'
import { draw } from '../lib/luck'
import { thisSeason, type LiveShow } from '../lib/season'
import { Facts, MarkButtons, Poster, TitleButton } from './ShowBits'

type State = { status: 'waiting' } | { status: 'live'; shows: LiveShow[] } | { status: 'away'; shows: Card[] }

/** Another dozen of the season's shows on every visit, still the best rated first. */
const aDozen = (found: LiveShow[]) => {
  const drawn = draw(found, 12)
  return found.filter((s) => drawn.includes(s))
}

/** If AniList can't be reached: some of the newest shows from our own list. */
const recent = () =>
  draw(
    shows
      .filter((s) => s.type === 'TV' && s.score)
      .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.score! - a.score!)
      .slice(0, 48),
    8,
  )

export function Season() {
  const root = useRef<HTMLElement>(null)
  const [state, setState] = useState<State>({ status: 'waiting' })
  const [tries, setTries] = useState(0)

  // Asked for only when the visitor gets near this part of the page.
  useEffect(() => {
    let current = true
    const ask = () =>
      thisSeason().then(
        (found) => current && setState({ status: 'live', shows: aDozen(found) }),
        () => current && setState({ status: 'away', shows: recent() }),
      )
    if (tries > 0) {
      void ask()
      return () => {
        current = false
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        void ask()
      },
      { rootMargin: '900px' },
    )
    io.observe(root.current!)
    return () => {
      current = false
      io.disconnect()
    }
  }, [tries])

  useExtras() // so the later seasons among them are known as such
  const away = state.status === 'away'

  return (
    <section className="season" id="season" ref={root} aria-labelledby="season-title">
      <div className="section-head">
        <h2 className="section-title" id="season-title">
          {away ? 'Recent and worth your time' : 'Airing this season'}
        </h2>
        <p className="section-note">
          {away
            ? 'We couldn’t reach AniList for this season’s list, so these are recent picks from our own catalogue.'
            : 'What’s on TV in Japan this season, a different dozen on every visit, straight from AniList.'}
          {away && (
            <button
              className="btn btn--text"
              type="button"
              onClick={() => {
                setState({ status: 'waiting' })
                setTries((n) => n + 1)
              }}
            >
              Try again
            </button>
          )}
        </p>
      </div>

      <ul className="cards" aria-busy={state.status === 'waiting'}>
        {state.status === 'waiting'
          ? Array.from({ length: 8 }, (_, i) => (
              <li className="card card--waiting glass" key={i} aria-hidden="true">
                <span className="poster poster--card" />
                <span className="card__line" />
                <span className="card__line card__line--short" />
              </li>
            ))
          : state.shows.map((s) => (
              <li className="card glass" key={s.id}>
                <Poster show={entryById(s.id) ?? s} className="poster--card" />
                <div className="card__body">
                  <h3 className="card__title">
                    <TitleButton show={entryById(s.id) ?? s}>{s.title}</TitleButton>
                  </h3>
                  <Facts show={{ ...entryById(s.id), ...s }} />
                  {'genres' in s && (
                    <p className="card__why">
                      {state.status === 'live' && (s as LiveShow).score ? `Scored ${(s as LiveShow).score!.toFixed(1)}. ` : ''}
                      {(s as LiveShow).genres.slice(0, 3).join(', ')}
                    </p>
                  )}
                </div>
                <MarkButtons show={s} size="compact" />
              </li>
            ))}
      </ul>
    </section>
  )
}
