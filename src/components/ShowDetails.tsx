import { memo, useEffect, useState, type CSSProperties } from 'react'
import { cap, isFilm, largePoster, listOf, longestWord, showById, smallPoster, type Card, type Show } from '../data/catalogue'
import { entryById, namedSeasons, useExtras, type Extra } from '../data/extras'
import { usePitch } from '../data/pitches'
import { surpriseMe, turnTo } from '../lib/panels'
import { oneShow, type LiveShow } from '../lib/season'
import { neighboursOf } from '../lib/similar'
import { ArrowOutIcon, SparkIcon } from './Icons'
import { Facts, MarkButtons, Moods, Poster, TitleButton } from './ShowBits'

const INTENSITY = ['Very calm', 'Easy-going', 'Somewhere in the middle', 'Intense', 'Overwhelming']
const DARKNESS = ['Light', 'Some heavy moments', 'Very dark']
const LEVEL = { new: 'Anyone, even a first anime', some: 'Anyone who has seen a few', deep: 'People who like to dig' }

/** What a later season is, or an extra without a description of its own. The show's description follows. */
function Belongs({ extra, show, name }: { extra: Extra; show: Show; name?: string }) {
  const n = extra.episodes ?? 1
  const short = (extra.minutes ?? 24) <= 15 ? 'short ' : ''
  const kinds: Record<string, string> = {
    OVA: n > 1 ? `an OVA of ${n} episodes` : 'an OVA',
    ONA: n > 1 ? `a web series of ${n} ${short}episodes` : `a ${short}web special`,
    Special: n > 1 ? `a set of ${n} ${short}specials` : `a ${short}special`,
    TV: n > 1 ? `a series of ${n} ${short}episodes` : 'a TV special',
  }
  return (
    <p className="details__belongs">
      This is {name?.toLowerCase() ?? (isFilm(extra) ? 'a film' : kinds[extra.type])}.{' '}
      {name ? (
        <>
          If you haven’t seen <TitleButton show={show} onOpen={turnTo} /> yet, begin with season&nbsp;1. Here’s what the show is about:
        </>
      ) : (
        `Here’s what the ${isFilm(show) ? 'film' : 'show'} it belongs to is about:`
      )}
    </p>
  )
}

/** Worked out again only for another show, as it means comparing it with every one on the list. */
const Near = memo(function Near({ show }: { show: Show }) {
  return (
    <section className="details__near" aria-labelledby="near-title">
      <h3 id="near-title">More like this</h3>
      <ul>
        {neighboursOf(show, 4).map((n) => (
          <li key={n.show.id}>
            <Poster show={n.show} className="poster--tiny" onOpen={turnTo} />
            <div>
              <h4>
                <TitleButton show={n.show} onOpen={turnTo} />
              </h4>
              <p>{listOf(n.traits.map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t)))}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
})

export function ShowDetails({ card, surprise }: { card: Card; surprise?: boolean }) {
  useExtras()
  const entry = entryById(card.id)
  const extra = entry && 'of' in entry ? entry : undefined
  // The show that it is, or that it belongs to.
  const show = entry && showById(entry.part?.of ?? extra?.of ?? entry.id)
  const seasons = show && (!extra || extra.part) ? namedSeasons(show) : []
  // A later season is as intense, as dark and about the same as its show. A film may not be.
  const traits = showById(card.id) ?? (extra?.part && show)
  const pitch = usePitch(extra?.bare ? extra.of : entry?.id)
  // A card from the live season brings its own score, genres and synopsis. One from the watchlist has to ask for them again.
  const [live, setLive] = useState<Partial<LiveShow>>(card)
  const unknown = !entry && live.synopsis === undefined

  useEffect(() => {
    if (!unknown) return
    let current = true
    oneShow(card.id).then(
      (found) => current && setLive(found),
      () => {}, // The page already shows everything it needs.
    )
    return () => {
      current = false
    }
  }, [card.id, unknown])

  const { score, genres = [] } = entry ?? live
  const [digits, source] = !entry ? [1, 'on AniList'] : entry.average ? [1, 'average rating across anime sites'] : [2, 'on MyAnimeList']

  return (
    <article className="details">
      {surprise && (
        <div className="details__surprise">
          <p>How about this one?</p>
          <button className="btn btn--line" type="button" onClick={surpriseMe}>
            <SparkIcon />
            Show me another
          </button>
        </div>
      )}
      <div className="details__body">
        <div className="details__side">
          <img
            className="details__poster"
            src={largePoster(card.poster)}
            alt={`${card.title} poster`}
            width={225}
            height={327}
            style={{ backgroundImage: `url(${smallPoster(card.poster)})` }} // the one from the page, until the large one is there
          />
          <MarkButtons show={card} size="panel" />
        </div>
        <div className="details__main">
          <div className="details__head">
            <h2
              className="details__title"
              tabIndex={-1}
              style={{ '--fit': Math.min(1, Math.sqrt(32 / card.title.length)), '--word': longestWord(card.title) } as CSSProperties}
            >
              {card.title}
            </h2>
            {entry?.romaji && <p className="details__romaji">{entry.romaji}</p>}
            <Facts show={entry ?? card} />
            {score && (
              <p className="details__score">
                <span className="meter__num">{score.toFixed(digits)}</span>
                {source}
              </p>
            )}
          </div>

          {extra?.bare && <Belongs extra={extra} show={show!} name={seasons.find((s) => s.entry === extra)?.name} />}
          {entry && <p className="details__pitch">{pitch}</p>}
          {!entry && live.synopsis && (
            <p className="details__pitch">
              {live.synopsis}{' '}
              <a className="details__source" href={live.page} target="_blank" rel="noreferrer">
                Synopsis from AniList.
              </a>
            </p>
          )}

          {traits && <Moods moods={traits.moods} />}
          <dl className="details__list">
            {seasons.length > 1 && (
              <div>
                <dt>Seasons</dt>
                <dd>
                  <ul className="seasons">
                    {seasons.map(({ entry: s, name }) => (
                      <li key={s.id} aria-current={s.id === card.id || undefined}>
                        {s.id === card.id ? name : <TitleButton show={s} onOpen={turnTo}>{name}</TitleButton>}
                        <span>
                          {s.episodes ? `${s.episodes} episode${s.episodes === 1 ? '' : 's'}` : 'Still airing'}, {s.year}
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            {extra && !extra.part && (
              <div>
                <dt>Part of</dt>
                <dd>
                  <TitleButton show={show!} onOpen={turnTo} />
                </dd>
              </div>
            )}
            {genres.length > 0 && (
              <div>
                <dt>Genres</dt>
                <dd>{listOf(genres)}</dd>
              </div>
            )}
            {traits && (
              <>
                <div>
                  <dt>How intense</dt>
                  <dd>{INTENSITY[traits.intensity - 1]}</dd>
                </div>
                <div>
                  <dt>How dark</dt>
                  <dd>{DARKNESS[traits.dark - 1]}</dd>
                </div>
                <div>
                  <dt>Good for</dt>
                  <dd>{LEVEL[traits.level]}</dd>
                </div>
                <div>
                  <dt>It’s about</dt>
                  <dd>{cap(listOf(traits.themes))}</dd>
                </div>
              </>
            )}
          </dl>

          <a className="link" href={`https://myanimelist.net/anime/${card.id}`} target="_blank" rel="noreferrer">
            See it on MyAnimeList
            <ArrowOutIcon />
          </a>
        </div>
      </div>

      {show && <Near show={show} />}
    </article>
  )
}
