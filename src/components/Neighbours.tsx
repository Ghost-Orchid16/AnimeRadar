import { neighbours, seedShow } from '../data/sample'
import { SearchIcon } from './Icons'

export function Neighbours() {
  return (
    <section className="neighbours" id="similar" aria-labelledby="neighbours-title">
      <div className="section-head">
        <h2 className="section-title" id="neighbours-title">
          Loved a show? Find its neighbours.
        </h2>
        <p className="section-note">Search any show in the catalogue and see what it has in common with others.</p>
      </div>

      <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="search__label" htmlFor="similar-q">
          A show you loved
        </label>
        <div className="search__row">
          <SearchIcon />
          <input id="similar-q" type="search" placeholder="Frieren, Haikyu!!, Cowboy Bebop…" autoComplete="off" />
          <button className="btn btn--pink" type="submit">
            Find similar shows
          </button>
        </div>
      </form>

      <div className="neighbours__sample">
        <div className="seed">
          <img className="seed__poster" src={seedShow.poster} alt="" width={120} height={175} loading="lazy" />
          <p className="seed__text">
            Because you loved
            <strong>{seedShow.title}</strong>
          </p>
        </div>
        <ul className="neighbours__list">
          {neighbours.map((n) => (
            <li className="neighbour" key={n.show.title}>
              <img className="neighbour__poster" src={n.show.poster} alt="" width={225} height={327} loading="lazy" />
              <h3 className="neighbour__title">{n.show.title}</h3>
              <p className="neighbour__facts">
                {n.show.year}, {n.show.episodes} episodes, {n.show.studio}
              </p>
              <p className="neighbour__shared-label">In common</p>
              <ul className="neighbour__shared">
                {n.shared.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
