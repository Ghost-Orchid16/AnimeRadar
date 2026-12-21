import { DuskScene } from './components/DuskScene'
import { ResultCard, type CardShow } from './components/ResultCard'

// Design mockup: home page with the scroll scene, a moment, and one result card.
// Data is hard-coded until the catalogue and the Jikan build step exist.

const steinsGate: CardShow = {
  title: 'Steins;Gate',
  poster: 'https://cdn.myanimelist.net/images/anime/1935/127974.jpg',
  year: 2011,
  episodes: 24,
  studio: 'White Fox',
  score: 9.07,
  pitch:
    'A self-styled mad scientist turns a microwave into a way to text the past, and every message he sends costs more than he planned.',
  moods: ['Mind-bending', 'Emotional', 'Dark'],
}

const moods = ['Hype', 'Cozy', 'Emotional', 'Dark', 'Funny', 'Mind-bending', 'Romantic', 'Epic', 'Chill']

export default function App() {
  return (
    <>
      <header className="bar">
        <a className="wordmark" href="#top">
          AnimeRadar
        </a>
        <nav className="bar__nav" aria-label="Main">
          <a href="#quiz">Mood quiz</a>
          <a href="#similar">More like this</a>
          <a href="#moments">Moments</a>
          <a href="#watchlist">
            Watchlist <span className="bar__count">3</span>
          </a>
        </nav>
      </header>

      <main id="top">
        <DuskScene
          opening={
            <>
              <h1 className="dusk__title">Find the anime that fits tonight.</h1>
              <p className="dusk__lede">
                Six quick questions about your mood and your time, then a short list picked from
                140 series and films we chose by hand.
              </p>
              <div className="dusk__actions">
                <a className="btn btn--sun" href="#quiz">
                  Take the mood quiz
                </a>
                <button className="btn btn--night">Surprise me</button>
              </div>
            </>
          }
          closing={
            <div className="tonight" id="quiz">
              <h2 className="tonight__title">The sun's down. What are you in the mood for?</h2>
              <ul className="tonight__moods" aria-label="Pick a mood to start the quiz">
                {moods.map((m) => (
                  <li key={m}>
                    <button className="mood">{m}</button>
                  </li>
                ))}
              </ul>
              <p className="tonight__skip">
                Not sure? <button className="btn btn--text">Skip this question</button>
              </p>
            </div>
          }
        />

        <div className="night">
          <section className="moment" id="moments" aria-labelledby="moment-title">
            <div className="moment__head">
              <h2 className="section-title" id="moment-title">
                A moment from the archive
              </h2>
              <button className="btn btn--line">Shuffle</button>
            </div>
            <figure className="frame">
              <div className="frame__picture">
                <img src={steinsGate.poster} alt="" />
                <blockquote className="frame__subtitle">
                  <p>El Psy Kongroo.</p>
                </blockquote>
              </div>
              <figcaption className="frame__caption">
                <span>Okabe signs off a phone call to nobody, the way he always does.</span>
                <span className="frame__source">Rintaro Okabe in Steins;Gate, episode 1</span>
              </figcaption>
            </figure>
            <div className="moment__links">
              <a className="link" href="#steins-gate">
                Open Steins;Gate
              </a>
              <a
                className="link"
                href="https://www.youtube.com/results?search_query=Steins%3BGate+El+Psy+Kongroo"
                target="_blank"
                rel="noreferrer"
              >
                Find the scene on YouTube
              </a>
            </div>
          </section>

          <section className="results" aria-labelledby="results-title">
            <div className="results__head">
              <h2 className="section-title" id="results-title">
                Your short list
              </h2>
              <p className="results__note">Sample result, to show how matches will look.</p>
            </div>
            <ResultCard
              show={steinsGate}
              match={92}
              why="You asked for mind-bending and said a slow start is fine. The first half is a hangout; the second half pays every scene of it back."
            />
          </section>

          <section className="similar" id="similar" aria-labelledby="similar-title">
            <h2 className="section-title" id="similar-title">
              Loved a show? Find its neighbours.
            </h2>
            <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="similar-q">A show you loved</label>
              <div className="search__row">
                <input id="similar-q" type="search" placeholder="Frieren, Haikyu!!, Cowboy Bebop…" />
                <button className="btn btn--sun" type="submit">
                  Find similar shows
                </button>
              </div>
            </form>
          </section>

          <footer className="footer">
            <p className="wordmark wordmark--small">AnimeRadar</p>
            <p>
              Scores, posters and episode counts come from{' '}
              <a href="https://myanimelist.net" target="_blank" rel="noreferrer">
                MyAnimeList
              </a>{' '}
              through the free{' '}
              <a href="https://jikan.moe" target="_blank" rel="noreferrer">
                Jikan API
              </a>
              . AnimeRadar is a fan project and isn't affiliated with either.
            </p>
          </footer>
        </div>
      </main>
    </>
  )
}
