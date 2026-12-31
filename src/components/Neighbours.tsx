import { useId, useRef, useState, type CSSProperties } from 'react'
import { longestWord, showById, shows, smallPoster, type Show } from '../data/catalogue'
import { useExtras, type Extra } from '../data/extras'
import { currentLists } from '../lib/lists'
import { draw } from '../lib/luck'
import { openShow } from '../lib/panels'
import { neighboursOf, search } from '../lib/similar'
import { SearchIcon } from './Icons'
import { Facts, MarkButtons, Poster, TitleButton } from './ShowBits'

/** Six well-loved shows that are easy to get into, others each time the site is opened. */
function drawStarters(): Show[] {
  const lists = currentLists()
  const from = { new: 7.3, some: 7.8, deep: Infinity } // the score they need
  return draw(shows.filter((s) => (s.score ?? 0) >= from[s.level] && !s.part && lists[s.id]?.mark !== 'no'), 6)
}

export function Neighbours() {
  const [query, setQuery] = useState('')
  const [seed, setSeed] = useState<Show | Extra | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [missed, setMissed] = useState('')
  const [starters] = useState(drawStarters)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  useExtras()
  const found = open ? search(query) : []

  const pick = (show: Show | Extra) => {
    setSeed(show)
    setQuery(show.title)
    setOpen(false)
    setActive(-1)
    setMissed('')
  }
  const clear = () => {
    setSeed(null)
    setQuery('')
    setMissed('')
    input.current?.focus()
  }
  const submit = () => {
    const first = active >= 0 ? found[active] : search(query, 1)[0]
    if (first) pick(first)
    else if (query.trim()) {
      setOpen(false)
      setMissed(query.trim())
    } else input.current?.focus()
  }

  return (
    <section className="neighbours" id="similar" aria-labelledby="neighbours-title">
      <div className="section-head">
        <h2 className="section-title" id="neighbours-title">
          Loved a show? Find its neighbours.
        </h2>
        <p className="section-note">Search any show in the catalogue and see what it has in common with others.</p>
      </div>

      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="search__label" htmlFor="similar-q">
          A show you loved
        </label>
        <div className="search__row glass">
          <SearchIcon />
          <input
            ref={input}
            id="similar-q"
            type="text"
            placeholder="Frieren, Haikyu!!, Cowboy Bebop…"
            autoComplete="off"
            enterKeyHint="search"
            role="combobox"
            aria-expanded={found.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
              setActive(-1)
              setMissed('')
            }}
            onFocus={(e) => {
              if (seed) e.target.select()
            }}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false)
              if (!found.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
              e.preventDefault()
              const by = e.key === 'ArrowDown' ? 1 : -1
              setActive((a) => (a + by + found.length + (a < 0 && by < 0 ? 1 : 0)) % found.length)
            }}
          />
          <button className="btn btn--pink" type="submit">
            Find similar shows
          </button>
          <ul className="suggest" id={listId} role="listbox" aria-label="Matching shows" hidden={!found.length}>
            {found.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Before the field loses focus, or the list would close first.
                onPointerDown={(e) => {
                  e.preventDefault()
                  pick(s)
                }}
              >
                <img src={smallPoster(s.poster)} alt="" width={36} height={52} loading="lazy" />
                <span>
                  {s.title}
                  <small>{s.year}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </form>

      <div aria-live="polite">
        {missed && (
          <p className="neighbours__missed">
            “{missed}” isn’t in our catalogue. Check the spelling, try its English or Japanese title, or start from one of these.
          </p>
        )}
      </div>

      {seed ? (
        <div className="neighbours__sample" key={seed.id}>
          <div className="seed glass">
            <Poster show={seed} className="seed__poster" large />
            <div className="seed__text">
              <p>Because you loved</p>
              <h3 style={{ '--word': longestWord(seed.title) } as CSSProperties}>
                <TitleButton show={seed} />
              </h3>
              <button className="btn btn--text" type="button" onClick={clear}>
                Try another show
              </button>
            </div>
          </div>
          <ul className="neighbours__list">
            {/* A film or a later season has the neighbours of its show. */}
            {neighboursOf(showById('of' in seed ? seed.of : seed.id)!).map((n) => (
              <li className="neighbour glass" key={n.show.id}>
                <Poster show={n.show} className="poster--card" />
                <div className="neighbour__body">
                  <h3 className="card__title">
                    <TitleButton show={n.show} />
                  </h3>
                  <Facts show={n.show} />
                  <p className="neighbour__shared-label">In common</p>
                  <ul className="neighbour__shared">
                    {n.traits.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <MarkButtons show={n.show} size="compact" />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="starters">
          <p className="starters__label" id="starters-label">
            Or start from one of these
          </p>
          <ul aria-labelledby="starters-label">
            {starters.map((s) => (
              <li key={s.id}>
                <button
                  className="starter glass"
                  type="button"
                  style={{ '--word': longestWord(s.title) } as CSSProperties}
                  onClick={(e) => openShow(s, e.currentTarget)}
                >
                  <img src={smallPoster(s.poster)} alt="" width={225} height={327} loading="lazy" />
                  {s.title.replace(/: Beyond.*/, '')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
