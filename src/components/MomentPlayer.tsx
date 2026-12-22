import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { moments } from '../data/sample'
import { paintSeaScene } from '../scene/landscape'
import { ArrowOutIcon, EyeIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, ShuffleIcon } from './Icons'

gsap.registerPlugin(useGSAP)

const DWELL = 9 // seconds on each moment while playing

export function MomentPlayer() {
  const root = useRef<HTMLElement>(null)
  const art = useRef<HTMLCanvasElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const m = moments[index]
  const hidden = m.spoiler && !revealed

  // The sea is painted to the frame's own size.
  useEffect(() => {
    const cv = art.current!
    const frame = cv.parentElement!
    let lastW = 0
    const paint = () => {
      const w = frame.clientWidth
      const h = frame.clientHeight
      if (!w || Math.abs(w - lastW) < 2) return
      lastW = w
      paintSeaScene(cv, w, h)
    }
    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(frame)
    return () => ro.disconnect()
  }, [])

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
        <p className="section-note">Lines people still quote, and where to find them.</p>
      </div>

      <figure className={`player${hidden ? ' is-spoiler' : ''}`}>
        <div className="player__frame">
          <canvas className="player__art" ref={art} aria-hidden="true" />
          <div className="player__ui">
            <blockquote className="player__quote player__swap" aria-live="polite">
              <p>{m.quote}</p>
            </blockquote>
            <figcaption className="player__who player__swap">
              {m.who} in <cite>{m.show}</cite>, {m.where}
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
          <p className="player__context player__swap">{m.context}</p>
          <div className="player__links">
            <a className="link" href={`#${encodeURIComponent(m.show)}`}>
              Open {m.show}
            </a>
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
