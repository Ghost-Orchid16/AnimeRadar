import { Hanko } from './Hanko'

export type CardShow = {
  title: string
  poster: string
  year: number
  episodes: number | null
  studio: string
  score: number
  pitch: string
}

type Props = { show: CardShow; match: number; why: string }

export function ResultCard({ show, match, why }: Props) {
  return (
    <article className="card">
      <div className="card__poster">
        <img src={show.poster} alt={`${show.title} poster`} loading="lazy" width={225} height={327} />
        <Hanko value={match} />
      </div>
      <div className="card__body">
        <h3 className="card__title">{show.title}</h3>
        <p className="card__facts">
          {show.year}, {show.episodes} episodes, {show.studio}. MAL score {show.score.toFixed(2)}
        </p>
        <p className="card__pitch">{show.pitch}</p>
        <p className="card__why">
          <strong>Why it fits you:</strong> {why}
        </p>
        <div className="card__actions">
          <button className="btn btn--small btn--ink">Save to watchlist</button>
          <button className="btn btn--small">Seen it</button>
          <button className="btn btn--small btn--quiet">Not for me</button>
        </div>
      </div>
    </article>
  )
}
