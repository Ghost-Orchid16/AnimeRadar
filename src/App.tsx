import { useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { SkyScene } from './components/SkyScene'
import { MomentPlayer } from './components/MomentPlayer'
import { ShortList } from './components/ShortList'
import { Neighbours } from './components/Neighbours'
import { SparkIcon } from './components/Icons'
import { MOODS } from './data/sample'
import { useSmoothScroll } from './hooks/useSmoothScroll'

gsap.registerPlugin(ScrollTrigger, useGSAP)

// Design mockup: the scroll scene and one example of each section.
// Content is sample data until the catalogue and the Jikan build step exist.

export default function App() {
  useSmoothScroll()
  const page = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      // The bar turns solid once the sky has scrolled away.
      ScrollTrigger.create({
        trigger: '.evening',
        start: 'top 80px',
        toggleClass: { targets: '.bar', className: 'is-solid' },
      })
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.utils.toArray<HTMLElement>('.section-head').forEach((head) => {
          gsap.from(head.children, {
            y: 24,
            opacity: 0,
            duration: 1.1,
            ease: 'expo.out',
            stagger: 0.08,
            scrollTrigger: { trigger: head, start: 'top 85%', once: true },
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
        <SkyScene
          opening={
            <>
              <p className="sky__kana" lang="ja" aria-hidden="true">
                今夜のアニメ
              </p>
              <h1 className="sky__title">
                <span className="line">
                  <span>Find the anime</span>
                </span>{' '}
                <span className="line">
                  <span>
                    that fits <em>tonight</em>.
                  </span>
                </span>
              </h1>
              <p className="sky__lede">
                Answer six quick questions about your mood and your time. We pick from 140 series and films
                chosen by hand.
              </p>
              <div className="sky__actions">
                <a className="btn btn--white" href="#quiz">
                  Take the mood quiz
                </a>
                <button className="btn btn--ghost" type="button">
                  <SparkIcon />
                  Surprise me
                </button>
              </div>
            </>
          }
          closing={
            <div className="tonight" id="quiz">
              <h2 className="tonight__title">The sky’s turning pink. What are you in the mood for?</h2>
              <ul className="tonight__moods" aria-label="Pick a mood to start the quiz">
                {MOODS.map((m) => (
                  <li key={m.name}>
                    <button className="mood" type="button" style={{ ['--mood' as string]: m.colour }}>
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="tonight__skip">
                Not sure?{' '}
                <button className="btn btn--text" type="button">
                  Skip this question
                </button>
              </p>
            </div>
          }
        />

        <div className="evening">
          <MomentPlayer />
          <ShortList />
          <Neighbours />
        </div>
      </main>

      <footer className="footer">
        <p className="wordmark wordmark--small">AnimeRadar</p>
        <p className="footer__credit">
          Scores, posters and episode counts come from{' '}
          <a href="https://myanimelist.net" target="_blank" rel="noreferrer">
            MyAnimeList
          </a>{' '}
          through the free{' '}
          <a href="https://jikan.moe" target="_blank" rel="noreferrer">
            Jikan API
          </a>
          . AnimeRadar is a fan project and isn’t affiliated with either.
        </p>
      </footer>
    </div>
  )
}
