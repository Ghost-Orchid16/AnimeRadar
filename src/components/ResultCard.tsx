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
  return (
    <article className="match">
      <img
        className="match__poster"
        src={show.poster}
        alt={`${show.title} poster`}
        loading="lazy"
        width={225}
        height={327}
      />
      <div className="match__body">
        <div className="match__head">
          <h3 className="match__title">{show.title}</h3>
          <p className="match__score" aria-label={`${match}% match`}>
            <span className="match__num">{match}</span>
            <span className="match__unit">% match</span>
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
