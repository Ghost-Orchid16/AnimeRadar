import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { showById } from '../data/catalogue'
import { moments as all } from '../data/moments'
import { draw, shuffle as mix } from '../lib/luck'
import { openShow } from '../lib/panels'
import seaTall from '../assets/scene/sea-tall.webp'
import seaWide from '../assets/scene/sea-wide.webp'
import { ArrowOutIcon, EyeIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, ShuffleIcon } from './Icons'

gsap.registerPlugin(useGSAP)

const DWELL = 9 // seconds on each moment while playing

/** In another order on every visit, beginning with a show that wasn’t met lately. Nobody is met by a spoiler warning first. */
function inAnyOrder() {
  const [{ first }] = draw(all.filter((m) => !m.spoiler).map((first) => ({ id: first.show, first })), 1)
  return [first, ...mix(all.filter((m) => m !== first))]
}

export function MomentPlayer() {
  const root = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [moments] = useState(inAnyOrder)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const m = moments[index]
  const show = showById(m.show)!
  const hidden = Boolean(m.spoiler) && !revealed

  const go = (next: number) => {
    setIndex((next + moments.length) % moments.length)
    setRevealed(false)
  }
  const shuffle = () => {
    let n = index
    while (n === index) n = Math.floor(Math.random() * moments.length)
    go(n)
  }

  // While playing, the line fills and the next moment follows.
  useEffect(() => {
    const el = bar.current!
    gsap.set(el, { '--progress': 0 })
    if (!playing) return
    const tween = gsap.to(el, {
      '--progress': 1,
      duration: DWELL,
      ease: 'none',
      onComplete: () => go(index + 1),
    })
    return () => {
      tween.kill()
    }
  }, [playing, index]) // go() reads only index, which is listed

  // Each new moment arrives the same way.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      gsap.fromTo(
        '.player__swap',
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.7, ease: 'expo.out', stagger: 0.06 },
      )
    },
    { scope: root, dependencies: [index] },
  )

  return (
    <section className="moments" id="moments" ref={root} aria-labelledby="moments-title">
      <div className="section-head">
        <h2 className="section-title" id="moments-title">
          A moment worth the whole season
        </h2>
        <p className="section-note">
          Lines people still quote, and where to find them. Wording varies a little between subtitles and dubs.
        </p>
      </div>

      <figure className={`player glass${hidden ? ' is-spoiler' : ''}`}>
        <div className="player__frame">
          <picture>
            <source media="(max-width: 720px)" srcSet={seaTall} />
            <img className="player__art" src={seaWide} alt="" width={2000} height={1100} loading="lazy" decoding="async" />
          </picture>
          <div className="player__ui">
            <blockquote className={`player__quote player__swap${m.quote.length > 80 ? ' is-long' : ''}`} aria-live="polite" aria-hidden={hidden}>
              <p>{m.quote}</p>
            </blockquote>
            <figcaption className="player__who player__swap">
              {hidden ? (
                <>
                  A spoiler for <cite>{show.title}</cite>
                </>
              ) : (
                <>
                  {m.who} in <cite>{show.title}</cite>. {m.where}.
                </>
              )}
            </figcaption>

            <div className="player__bar" ref={bar} aria-hidden="true">
              <span className="player__fill" />
              <span className="player__knob" />
            </div>

            <div className="player__controls">
              <button className="player__btn" type="button" onClick={shuffle} aria-label="Shuffle moments">
                <ShuffleIcon />
              </button>
              <button className="player__btn" type="button" onClick={() => go(index - 1)} aria-label="Previous moment">
                <PrevIcon />
              </button>
              <button
                className="player__play"
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? 'Pause' : 'Play through the moments'}
                aria-pressed={playing}
              >
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button className="player__btn" type="button" onClick={() => go(index + 1)} aria-label="Next moment">
                <NextIcon />
              </button>
              <span className="player__count">
                {index + 1} / {moments.length}
              </span>
            </div>

            {hidden && (
              <button className="btn btn--pink player__reveal" type="button" onClick={() => setRevealed(true)}>
                <EyeIcon />
                Show the spoiler
              </button>
            )}
          </div>
        </div>

        <div className="player__below">
          <p className="player__context player__swap" aria-hidden={hidden}>
            {m.context}
          </p>
          <div className="player__links">
            <button className="btn btn--text" type="button" onClick={(e) => openShow(show, e.currentTarget)}>
              Open {show.title}
            </button>
            <a
              className="link"
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(m.search)}`}
              target="_blank"
              rel="noreferrer"
            >
              Find the scene on YouTube
              <ArrowOutIcon />
            </a>
          </div>
        </div>
      </figure>
    </section>
  )
}
