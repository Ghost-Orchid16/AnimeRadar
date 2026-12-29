import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { SkyScene } from './components/SkyScene'
import { HeaderSearch } from './components/HeaderSearch'
import { MoodMatch } from './components/MoodMatch'
import { Matches } from './components/Matches'
import { MomentPlayer } from './components/MomentPlayer'
import { Neighbours } from './components/Neighbours'
import { Season } from './components/Season'
import { Logo } from './components/Logo'
import { Panels } from './components/Panels'
import { BookmarkIcon, SparkIcon } from './components/Icons'
import { scoresFromMal, shows } from './data/catalogue'
import { STEPS } from './data/steps'
import { useSmoothScroll } from './hooks/useSmoothScroll'
import { cardsOn, currentLists, useLists } from './lib/lists'
import { findMatches, NO_ANSWERS, type Answers, type Match } from './lib/match'
import { openWatchlist, surpriseMe } from './lib/panels'
import { goHome, goTo, prefersStill } from './lib/scroll'
import { paintLogo } from './scene/inks'

gsap.registerPlugin(ScrollTrigger, useGSAP)

type Result = { answers: Answers; matches: Match[] }

export default function App() {
  useSmoothScroll()
  const page = useRef<HTMLDivElement>(null)
  const logo = useRef<SVGSVGElement>(null)
  const panes = useRef<HTMLCanvasElement>(null)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Answers>(NO_ANSWERS)
  const [result, setResult] = useState<Result | null>(null)
  const [visit, setVisit] = useState(0) // the parts that have it as their key begin again with every new one
  const saved = cardsOn(useLists(), 'saved').length

  const finish = (a: Answers) => {
    setResult({ answers: a, matches: findMatches(a, currentLists(), 36) })
    setStep(STEPS.length)
  }
  const change = () => {
    setStep(0)
    goTo('mood-match')
  }
  const restart = () => {
    setAnswers(NO_ANSWERS)
    setResult(null)
    change()
  }
  /** Everything the way it was when the site was opened. The three lists aren't kept here, so they stay. */
  const reset = () => {
    setStep(0)
    setAnswers(NO_ANSWERS)
    setResult(null)
    setVisit((n) => n + 1)
  }

  // New matches push the page around, so the scroll positions are measured again before going there.
  useEffect(() => {
    ScrollTrigger.refresh()
    if (!result) return
    goTo('matches')
    document.getElementById('matches-title')?.focus({ preventScroll: true })
  }, [result])

  useGSAP(
    () => {
      // The bar gets its glass the moment the page starts to slide along under it.
      const bar = page.current!.querySelector('.bar')!
      ScrollTrigger.create({
        trigger: '.evening',
        start: 'top bottom',
        onEnter: () => {
          bar.classList.add('is-solid')
          paintLogo(logo.current!, 2)
        },
        onLeaveBack: () => {
          bar.classList.remove('is-solid')
          if (prefersStill()) paintLogo(logo.current!, 1)
        },
      })
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.utils.toArray<HTMLElement>('.moments .section-head, .neighbours .section-head, .season .section-head').forEach((head) => {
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
    { scope: page, dependencies: [visit], revertOnUpdate: true },
  )

  return (
    <div className="page" ref={page}>
      <div className="panes" aria-hidden="true">
        <canvas ref={panes} />
      </div>

      <header className="bar">
        <a
          className="bar__logo"
          href="#top"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey) return // opens it in a new tab
            e.preventDefault()
            goHome(reset)
          }}
        >
          <Logo ref={logo} light={prefersStill() ? 1 : 0} />
        </a>
        <HeaderSearch />
        <nav className="bar__nav" aria-label="Main">
          <a href="#mood-match">Mood Match</a>
          <a href="#similar">More like this</a>
          <a href="#moments">Moments</a>
          <a href="#season">This season</a>
        </nav>
        <button className="bar__list" type="button" onClick={openWatchlist} aria-label={`Watchlist, ${saved} saved`}>
          <BookmarkIcon />
          <span className="bar__list-name">Watchlist</span>
          <span className="bar__count">{saved}</span>
        </button>
      </header>

      <main id="top">
        <SkyScene
          panes={panes}
          onLight={(light) => paintLogo(logo.current!, light)}
          opening={
            <>
              <p className="sky__kana" lang="ja" aria-hidden="true">
                次に見るアニメ
              </p>
              <h1 className="sky__title">
                <span className="line">
                  <span>So, what are</span>
                </span>{' '}
                <span className="line">
                  <span>
                    we <em>watching</em>?
                  </span>
                </span>
              </h1>
              <p className="sky__lede">
                Tell us how you feel and how much time you have, and we’ll find your anime. We pick from {shows.length}{' '}
                series and films chosen by hand.
              </p>
              <div className="sky__actions">
                <button className="btn btn--white" type="button" onClick={() => goTo('mood-match')}>
                  Find my anime
                </button>
                <button className="btn btn--ghost" type="button" onClick={surpriseMe}>
                  <SparkIcon />
                  Surprise me
                </button>
              </div>
            </>
          }
          closing={
            <div id="mood-match">
              <MoodMatch
                key={visit}
                step={step}
                answers={answers}
                onStep={setStep}
                onAnswer={setAnswers}
                onDone={finish}
                onRestart={restart}
                onSurprise={surpriseMe}
              />
            </div>
          }
        />

        <div className="evening">
          {result && <Matches {...result} onChange={change} onRestart={restart} />}
          <MomentPlayer key={`moments ${visit}`} />
          <Neighbours key={`similar ${visit}`} />
          <Season />
        </div>
      </main>

      <footer className="footer glass">
        <div className="footer__logo">
          <Logo light={2} />
        </div>
        <p className="footer__credit">
          Posters and this season’s list come from{' '}
          <a href="https://myanimelist.net" target="_blank" rel="noreferrer">
            MyAnimeList
          </a>
          , through the free{' '}
          <a href="https://jikan.moe" target="_blank" rel="noreferrer">
            Jikan API
          </a>
          .{' '}
          {!scoresFromMal && (
            <>
              Years, studios, episode counts and average ratings come from the{' '}
              <a href="https://github.com/manami-project/anime-offline-database" target="_blank" rel="noreferrer">
                anime-offline-database
              </a>
              , used under the{' '}
              <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
                ODbL
              </a>
              .{' '}
            </>
          )}
          The picks, moods and descriptions are our own. AnimeRadar is a fan project and isn’t affiliated with any of them.
        </p>
      </footer>

      <Panels />
    </div>
  )
}
