import { flushSync } from 'react-dom'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { isFilm, lengthLabel, smallPoster, type Card } from '../data/catalogue'
import { useExtras } from '../data/extras'
import { openShow } from '../lib/panels'
import { prefersStill } from '../lib/scroll'
import { getReady, search } from '../lib/similar'
import { CloseIcon, SearchIcon } from './Icons'

/** How wide the field gets, how much of that lies to the right of the button it opens from, and what it lies over. */
type Room = { width: number; after: number; over: '' | ' is-over' | ' is-over is-whole' }

/** The magnifier in the bar. It pops up a little, then slides open into a field with suggestions under it. */
export function HeaderSearch() {
  const root = useRef<HTMLFormElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const motion = useRef<gsap.core.Timeline>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const [room, setRoom] = useState<Room>({ width: 400, after: 0, over: '' })
  const listId = useId()
  const extras = useExtras()
  const found = open ? search(query) : []
  useEffect(() => (extras.length ? getReady() : undefined), [extras])

  // Towards the logo where there is room for it, over the links where there isn't, and on a phone over the whole bar.
  const measure = (): Room => {
    const bar = root.current!.closest('.bar')!
    const { left, right } = root.current!.getBoundingClientRect()
    const free = right - bar.querySelector('.bar__logo')!.getBoundingClientRect().right - 28
    if (free >= 300) return { width: Math.min(400, free), after: 0, over: '' }
    const pad = parseFloat(getComputedStyle(bar).paddingLeft)
    const end = bar.clientWidth - pad
    const whole = end - left < 300
    return { width: end - (whole ? pad : left), after: end - right, over: whole ? ' is-over is-whole' : ' is-over' }
  }
  const show = () => {
    // At once, or the field could not take the focus yet and a phone would not bring up its keyboard.
    flushSync(() => {
      setRoom(measure())
      setQuery('')
      setActive(-1)
      setOpen(true)
    })
    input.current!.focus({ preventScroll: true })
  }
  const hide = () => {
    // The keyboard goes back to the button, unless it has already moved on to something else.
    if (root.current!.contains(document.activeElement)) button.current!.focus({ preventScroll: true })
    setOpen(false)
  }
  const pick = (s: Card, i: number) => {
    openShow(s, document.getElementById(`${listId}-${i}`)!)
    hide()
  }

  useGSAP(
    () => {
      if (!open && !motion.current) return
      motion.current?.kill()
      const tl = gsap.timeline({ defaults: { overwrite: 'auto' } })
      const inside = [input.current, field.current!.querySelector('.find__close')]
      const still = prefersStill()
      motion.current = tl
      if (open) {
        gsap.set(field.current, { visibility: 'visible' })
        if (still) {
          gsap.set(field.current, { '--shut': 0 })
          gsap.set(inside, { opacity: 1 })
          tl.to(field.current, { opacity: 1, duration: 0.15 })
          return
        }
        tl.to(field.current, { opacity: 1, duration: 0.08 })
          .to(field.current, { scale: 1.22, duration: 0.17, ease: 'power2.out' }, 0)
          .to(field.current, { scale: 1, duration: 0.3, ease: 'power2.inOut' }, 0.17)
          .to(field.current, { '--shut': 0, duration: 0.55, ease: 'power3.out' }, 0.23)
          .to(inside, { opacity: 1, duration: 0.22, stagger: 0.06 }, 0.42)
      } else {
        if (!still) {
          tl.to(inside, { opacity: 0, duration: 0.1 }).to(field.current, { '--shut': 1, scale: 1, duration: 0.28, ease: 'power3.inOut' }, 0)
        }
        tl.to(field.current, { opacity: 0, duration: 0.12 }, still ? 0 : 0.22).set(field.current, { visibility: 'hidden', '--shut': 1 })
      }
    },
    { scope: root, dependencies: [open] },
  )

  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (!root.current!.contains(e.target as Node)) hide()
    }
    const refit = () => setRoom(measure())
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    window.addEventListener('resize', refit)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      window.removeEventListener('resize', refit)
    }
  }, [open])

  return (
    <form
      ref={root}
      className={`find${open ? ' is-open' : ''}${room.over}`}
      role="search"
      style={{ '--width': `${room.width}px`, '--after': `${room.after}px` } as CSSProperties}
      onSubmit={(e) => {
        e.preventDefault()
        const i = Math.max(0, active)
        if (found[i]) pick(found[i], i)
        else input.current!.focus()
      }}
      onKeyDown={(e) => {
        // While Japanese is being typed, these keys belong to the keyboard's own list.
        if (!open || e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Escape') hide()
        if (!found.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
        e.preventDefault()
        const by = e.key === 'ArrowDown' ? 1 : -1
        setActive((a) => (a + by + found.length + (a < 0 && by < 0 ? 1 : 0)) % found.length)
      }}
    >
      <button ref={button} className="find__open" type="button" aria-label="Search for an anime" aria-expanded={open} onClick={show}>
        <SearchIcon />
      </button>
      <div ref={field} className="find__field" inert={!open}>
        <button className="find__go" type="submit" aria-label="Open the first match">
          <SearchIcon />
        </button>
        <input
          ref={input}
          type="text"
          placeholder="Search for an anime"
          aria-label="Search for an anime"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(-1)
          }}
        />
        <button className="find__close" type="button" aria-label="Close the search" onClick={hide}>
          <CloseIcon />
        </button>
      </div>
      <ul className="suggest find__list" id={listId} role="listbox" aria-label="Matching shows" hidden={!found.length}>
        {found.map((s, i) => (
          <li
            key={s.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            // Takes the focus when pressed, so it can go back to the button without leaving a ring around it.
            tabIndex={-1}
            onClick={() => pick(s, i)}
          >
            <img src={smallPoster(s.poster)} alt="" width={36} height={52} />
            <span>
              {s.title}
              <small>
                {s.year}, {isFilm(s) ? 'film' : lengthLabel(s)}
              </small>
            </span>
          </li>
        ))}
      </ul>
      <div aria-live="polite">
        {open && query.trim() !== '' && !found.length && (
          <p className="suggest find__none">Not among our shows yet. Try its English or Japanese title.</p>
        )}
      </div>
    </form>
  )
}
