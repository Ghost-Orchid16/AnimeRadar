import { useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { DuskScene } from './components/DuskScene'
import { Moments } from './components/Moments'
import { NightLine } from './components/NightLine'
import { ResultCard, type CardShow } from './components/ResultCard'
import { useSmoothScroll } from './hooks/useSmoothScroll'

gsap.registerPlugin(ScrollTrigger, useGSAP)

// Design mockup: the scroll scene, a moment, one result card and the search.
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
  useSmoothScroll()
  const page = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      // The bar turns solid once the scene has scrolled away.
      ScrollTrigger.create({
        trigger: '.night',
        start: 'top 72px',
        toggleClass: { targets: '.bar', className: 'is-solid' },
      })
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.utils.toArray<HTMLElement>('.section-title').forEach((t) => {
          gsap.from(t, {
            y: 28,
            opacity: 0,
            duration: 1,
            ease: 'expo.out',
            scrollTrigger: { trigger: t, start: 'top 85%', once: true },
          })
        })
      })
      return () => mm.revert()
    },
    { scope: page },
  )

  return (
    <div ref={page}>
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
              <p className="dusk__kana" lang="ja" aria-hidden="true">
                今夜のアニメ
              </p>
              <h1 className="dusk__title">
                <span className="dusk__line">
                  <span>Find the anime</span>
                </span>{' '}
                <span className="dusk__line">
                  <span>that fits tonight.</span>
                </span>
              </h1>
              <p className="dusk__lede">
                Six quick questions about your mood and your time, then a short list picked from
                140 series and films we chose by hand.
              </p>
              <div className="dusk__actions">
                <a className="btn btn--sun btn--big" href="#quiz">
                  Take the mood quiz
                </a>
                <button className="btn btn--night btn--big">Surprise me</button>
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
          <Moments />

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
        </div>

        <footer className="footer">
          <NightLine />
          <div className="footer__inner">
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
          </div>
        </footer>
      </main>
    </div>
  )
}
