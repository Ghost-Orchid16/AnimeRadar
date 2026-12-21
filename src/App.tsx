import { Bubble } from './components/Bubble'
import { ResultCard, type CardShow } from './components/ResultCard'

// Design mockup: the home page "cover" and one result card.
// Data here is hard-coded until the catalogue and Jikan build step exist.

const steinsGate: CardShow = {
  title: 'Steins;Gate',
  poster: 'https://cdn.myanimelist.net/images/anime/1935/127974.jpg',
  year: 2011,
  episodes: 24,
  studio: 'White Fox',
  score: 9.07,
  pitch:
    'A self-styled mad scientist turns a microwave into a way to text the past, and every message he sends costs more than he planned.',
}

export default function App() {
  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead__title">
          <h1 className="logo">AnimeRadar</h1>
          <p className="masthead__kana" lang="ja" aria-hidden="true">
            アニメレーダー
          </p>
        </div>
        <p className="masthead__issue">December 2026 issue</p>
        <nav className="nav" aria-label="Main">
          <a href="#quiz" aria-current="page">Mood quiz</a>
          <a href="#similar">More like this</a>
          <a href="#moments">Moments</a>
          <a href="#watchlist">
            Watchlist <span className="nav__count">3</span>
          </a>
        </nav>
      </header>

      <main>
        <section className="spread" aria-label="Start here">
          <div className="panel panel--hero" id="quiz">
            <div className="panel__inner">
              <h2 className="hero__title">What should you watch tonight?</h2>
              <p className="hero__lede">
                Six quick questions about your mood, your favourite genres and how much time you
                have. Skip any you don't care about.
              </p>
              <div className="hero__actions">
                <button className="btn btn--red">Start the quiz</button>
                <button className="btn">Surprise me</button>
              </div>
              <p className="hero__note">From a hand-picked list of 140 series and films, from classics to 2025.</p>
            </div>
          </div>

          <div className="panel panel--moment" id="moments">
            <div className="panel__inner tone">
              <h2 className="moment__label">A random moment</h2>
              <Bubble tail="left" className="moment__bubble">
                <p className="moment__quote">El Psy Kongroo.</p>
              </Bubble>
              <div className="moment__caption">
                <p>
                  Okabe signs off a call to nobody, as always.
                </p>
                <p className="moment__source">Rintaro Okabe, Steins;Gate, episode 1</p>
              </div>
              <div className="moment__actions">
                <button className="btn btn--small btn--ink">Shuffle</button>
                <a className="link" href="#steins-gate">Open the show</a>
                <a
                  className="link"
                  href="https://www.youtube.com/results?search_query=Steins%3BGate+El+Psy+Kongroo"
                  target="_blank"
                  rel="noreferrer"
                >
                  Find the scene on YouTube
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="strip" id="similar" aria-labelledby="similar-title">
          <h2 className="section-title" id="similar-title">
            Loved a show? Find more like it.
          </h2>
          <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="sr-only" htmlFor="similar-q">
              A show you loved
            </label>
            <input id="similar-q" type="search" placeholder="Try Frieren, Haikyu!! or Cowboy Bebop" />
            <button className="btn btn--ink" type="submit">
              Find similar
            </button>
          </form>
        </section>

        <section className="strip" aria-labelledby="results-title">
          <div className="strip__head">
            <h2 className="section-title" id="results-title">
              Your matches
            </h2>
            <p className="strip__aside">This is how quiz results will look.</p>
          </div>
          <ResultCard
            show={steinsGate}
            match={92}
            why="You picked mind-bending and said a slow start is fine. The first half is a hangout; the second half pays it all off."
          />
        </section>
      </main>

      <footer className="footer">
        <p>
          Scores, posters and episode counts come from{' '}
          <a href="https://myanimelist.net" target="_blank" rel="noreferrer">MyAnimeList</a> through
          the free{' '}
          <a href="https://jikan.moe" target="_blank" rel="noreferrer">Jikan API</a>. AnimeRadar
          is a fan project and isn't affiliated with either.
        </p>
      </footer>
    </div>
  )
}
