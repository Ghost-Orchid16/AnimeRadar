import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { cap, isFilm, largePoster, lengthLabel, moodColour, smallPoster, type Card } from '../data/catalogue'
import { setMark, useLists, type Mark } from '../lib/lists'
import { openShow } from '../lib/panels'
import { markWithNote } from '../lib/toast'
import { BookmarkIcon, CheckIcon, CloseIcon } from './Icons'

/** Year, length and studio. */
export function Facts({ show }: { show: Card }) {
  const film = isFilm(show)
  return (
    <ul className="facts" aria-label="Details">
      {show.year && <li>{show.year}</li>}
      {film && <li>Film</li>}
      {(!film || show.minutes) && <li>{lengthLabel(show)}</li>}
      {show.studio && <li>{show.studio}</li>}
    </ul>
  )
}

export function Moods({ moods }: { moods: string[] }) {
  return (
    <ul className="moods" aria-label="Moods">
      {moods.map((m) => (
        <li key={m} style={{ '--mood': moodColour(m) } as CSSProperties}>
          {cap(m)}
        </li>
      ))}
    </ul>
  )
}

/** The match, drawn like a player's progress line: a fill and a dot. Fills once, when it is first seen. */
export function Meter({ value, size = 'md' }: { value: number; size?: 'md' | 'sm' }) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = root.current!
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        el.classList.add('is-seen')
        io.disconnect()
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div className={`meter meter--${size}`} ref={root} style={{ '--value': value / 100 } as CSSProperties}>
      <p className="meter__label">
        <span className="meter__num">{value}%</span> match
      </p>
      <div className="meter__track" aria-hidden="true">
        <span className="meter__fill" />
        <span className="meter__dot" />
      </div>
    </div>
  )
}

type Open = (show: Card, pressed: Element) => void

/** A poster that opens the show. The title next to it does the same for keyboards and screen readers. */
export function Poster({ show, className, large, onOpen = openShow }: { show: Card; className: string; large?: boolean; onOpen?: Open }) {
  return (
    <button className={`poster ${className}`} type="button" tabIndex={-1} aria-hidden="true" onClick={(e) => onOpen(show, e.currentTarget)}>
      <img
        src={(large ? largePoster : smallPoster)(show.poster)}
        alt=""
        width={225}
        height={327}
        loading="lazy"
        decoding="async"
      />
    </button>
  )
}

export function TitleButton({ show, onOpen = openShow, children }: { show: Card; onOpen?: Open; children?: ReactNode }) {
  return (
    <button className="title-button" type="button" onClick={(e) => onOpen(show, e.currentTarget)}>
      {children ?? show.title}
    </button>
  )
}

/** Save, seen, not for me. Pressing one again takes it back. In a panel nothing disappears, so no message is needed. */
export function MarkButtons({ show, size = 'full' }: { show: Card; size?: 'full' | 'compact' | 'panel' }) {
  const mark = useLists()[show.id]?.mark
  const press = (m: Mark) => (size === 'panel' ? setMark : markWithNote)(show, mark === m ? null : m)
  const full = size !== 'compact'
  return (
    <div className={`marks marks--${size}`}>
      <button
        className={`btn ${mark === 'saved' ? 'btn--saved' : full ? 'btn--pink' : 'btn--line'}`}
        type="button"
        aria-pressed={mark === 'saved'}
        aria-label={`Save ${show.title} to your watchlist`}
        onClick={() => press('saved')}
      >
        <BookmarkIcon />
        {mark === 'saved' ? 'Saved' : full ? 'Save to watchlist' : 'Save'}
      </button>
      <button
        className={`btn ${full ? 'btn--line' : 'btn--quiet'}${mark === 'seen' ? ' is-on' : ''}`}
        type="button"
        aria-pressed={mark === 'seen'}
        aria-label={`Mark ${show.title} as seen`}
        onClick={() => press('seen')}
      >
        {full && <CheckIcon />}
        Seen it
      </button>
      <button
        className={`btn btn--quiet${mark === 'no' ? ' is-on' : ''}`}
        type="button"
        aria-pressed={mark === 'no'}
        aria-label={`${show.title} is not for me`}
        onClick={() => press('no')}
      >
        {full && <CloseIcon />}
        Not for me
      </button>
    </div>
  )
}
