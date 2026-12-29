import { useEffect, useState, type CSSProperties } from 'react'
import { cap, largePoster, listOf, showById, smallPoster, type Card } from '../data/catalogue'
import { usePitch } from '../data/pitches'
import { surpriseMe, turnTo } from '../lib/panels'
import { oneShow, type LiveShow } from '../lib/season'
import { neighboursOf } from '../lib/similar'
import { ArrowOutIcon, SparkIcon } from './Icons'
import { Facts, MarkButtons, Moods, Poster, TitleButton } from './ShowBits'

const INTENSITY = ['Very calm', 'Easy-going', 'Somewhere in the middle', 'Intense', 'Overwhelming']
const DARKNESS = ['Light', 'Some heavy moments', 'Very dark']
const LEVEL = { new: 'Anyone, even a first anime', some: 'Anyone who has seen a few', deep: 'People who like to dig' }

export function ShowDetails({ card, surprise }: { card: Card; surprise?: boolean }) {
  const show = showById(card.id)
  const pitch = usePitch(card.id)
  // A card from the live season brings its own score, genres and synopsis. One from the watchlist has to ask for them again.
  const [live, setLive] = useState<Partial<LiveShow>>(card)
  const bare = !show && live.synopsis === undefined

  useEffect(() => {
    if (!bare) return
    let current = true
    oneShow(card.id).then(
      (found) => current && setLive(found),
      () => {}, // The page already shows everything it needs.
    )
    return () => {
      current = false
    }
  }, [card.id, bare])

  const { score, genres = [] } = show ?? live
  const [digits, source] = !show ? [1, 'on AniList'] : show.average ? [1, 'average rating across anime sites'] : [2, 'on MyAnimeList']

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
            <h2 className="details__title" tabIndex={-1} style={{ '--fit': Math.min(1, Math.sqrt(32 / card.title.length)) } as CSSProperties}>
              {card.title}
            </h2>
            {show?.romaji && <p className="details__romaji">{show.romaji}</p>}
            <Facts show={show ?? card} />
            {score && (
              <p className="details__score">
                <span className="meter__num">{score.toFixed(digits)}</span>
                {source}
              </p>
            )}
          </div>

          {show && <p className="details__pitch">{pitch}</p>}
          {!show && live.synopsis && (
            <p className="details__pitch">
              {live.synopsis}{' '}
              <a className="details__source" href={live.page} target="_blank" rel="noreferrer">
                Synopsis from AniList.
              </a>
            </p>
          )}

          {show && <Moods moods={show.moods} />}
          <dl className="details__list">
            {genres.length > 0 && (
              <div>
                <dt>Genres</dt>
                <dd>{listOf(genres)}</dd>
              </div>
            )}
            {show && (
              <>
                <div>
                  <dt>How intense</dt>
                  <dd>{INTENSITY[show.intensity - 1]}</dd>
                </div>
                <div>
                  <dt>How dark</dt>
                  <dd>{DARKNESS[show.dark - 1]}</dd>
                </div>
                <div>
                  <dt>Good for</dt>
                  <dd>{LEVEL[show.level]}</dd>
                </div>
                <div>
                  <dt>It’s about</dt>
                  <dd>{cap(listOf(show.themes))}</dd>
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

      {show && (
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
      )}
    </article>
  )
}
