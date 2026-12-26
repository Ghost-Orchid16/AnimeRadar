import { useEffect, useState, type CSSProperties } from 'react'
import { cap, largePoster, listOf, scoresFromMal, showById, smallPoster, type Card } from '../data/catalogue'
import { liveFacts, type LiveFacts, type LiveShow } from '../lib/jikan'
import { surpriseMe, turnTo } from '../lib/panels'
import { neighboursOf } from '../lib/similar'
import { ArrowOutIcon, SparkIcon } from './Icons'
import { Facts, MarkButtons, Moods, Poster, TitleButton } from './ShowBits'

const INTENSITY = ['Very calm', 'Easy-going', 'Somewhere in the middle', 'Intense', 'Overwhelming']
const DARKNESS = ['Light', 'Some heavy moments', 'Very dark']
const LEVEL = { new: 'Anyone, even a first anime', some: 'Anyone who has seen a few', deep: 'People who like to dig' }

const votes = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString('en')} thousand` : n.toLocaleString('en')

export function ShowDetails({ card, surprise }: { card: Card; surprise?: boolean }) {
  const show = showById(card.id)
  // Cards from the live season bring their own score, genres and synopsis.
  const live: Partial<LiveShow> = show ? {} : card
  const [facts, setFacts] = useState<LiveFacts | null>(null)

  useEffect(() => {
    let current = true
    liveFacts(card.id).then(
      (f) => current && setFacts(f),
      () => {}, // The page already shows everything it needs.
    )
    return () => {
      current = false
    }
  }, [card.id])

  // Only a score that really came from MyAnimeList is called that.
  const malScore = facts?.score ?? live.score ?? (scoresFromMal ? show?.score : null)
  const synopsis = show ? null : (live.synopsis ?? facts?.synopsis)
  const genres = show?.genres ?? live.genres ?? []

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
            {malScore ? (
              <p className="details__score">
                <span className="meter__num">{malScore.toFixed(2)}</span>
                on MyAnimeList{facts?.votes ? `, from ${votes(facts.votes)} votes` : ''}
              </p>
            ) : (
              show?.score && (
                <p className="details__score">
                  <span className="meter__num">{show.score.toFixed(1)}</span>
                  average rating across anime sites
                </p>
              )
            )}
          </div>

          {show && <p className="details__pitch">{show.pitch}</p>}
          {synopsis && (
            <p className="details__pitch">
              {synopsis} <span className="details__source">Synopsis from MyAnimeList.</span>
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
