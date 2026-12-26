import { useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { useModal } from '../hooks/useModal'
import type { Origin } from '../lib/panels'
import { prefersStill } from '../lib/scroll'
import { CloseIcon } from './Icons'

gsap.registerPlugin(useGSAP)

const OPEN = 0.5
const SHUT = 0.32

type Props = {
  /** The id of the show in it. */
  show: number
  label: string
  /** What was pressed, on the page or in the popup itself. */
  from?: Origin
  /** It has gone on from the show it was opened for to another. */
  turned?: boolean
  onClose: () => void
  /** Lies on top, at the bottom of the screen. */
  note: ReactNode
  children: ReactNode
}

const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
const onScreen = (r: DOMRect) => r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth
/** The picture alone. The plain colour under it stays behind and keeps its place. */
const pictureIn = (from?: Origin) => from?.poster?.querySelector('img') ?? (from?.poster as HTMLImageElement | null | undefined)

/**
 * A show, popped open over the page. It grows out of the card that was pressed,
 * with the poster flying from its place there to its place here, and goes back
 * the same way.
 */
export function Popup({ show, label, from, turned, onClose, note, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const flight = useRef<HTMLImageElement>(null)
  const motion = useRef<gsap.core.Timeline>(null)
  const leaving = useRef(false)
  const pressed = useRef<EventTarget>(null)

  useModal(dialog)

  const { contextSafe } = useGSAP(
    () => {
      const el = sheet.current!
      const poster = el.querySelector<HTMLElement>('.details__poster')!
      if (turned) {
        area.current!.scrollTop = 0
        el.querySelector<HTMLElement>('.details__title')!.focus({ preventScroll: true })
      }
      if (prefersStill()) return

      const box = el.getBoundingClientRect()
      const place = poster.getBoundingClientRect()
      const tl = (motion.current = gsap.timeline())
      if (!turned) {
        const start = middle(from?.box ?? box)
        const end = middle(box)
        const scale = from ? Math.min(0.9, from.box.width / box.width) : 0.9
        tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.14, ease: 'none' }, 0)
          .fromTo(el, { x: start.x - end.x, y: start.y - end.y }, { x: 0, y: 0, duration: OPEN, ease: 'power3.out' }, 0)
          .fromTo(el, { scale }, { scale: 1, duration: OPEN, ease: 'back.out(1.2)', clearProps: 'transform' }, 0)
      }
      tl.from(
        el.querySelectorAll('.details__surprise, .details__main > *, .details__side .marks, .details__near'),
        { opacity: 0, y: 14, duration: 0.4, ease: 'power3.out', stagger: 0.03, clearProps: 'opacity,transform' },
        turned ? 0.04 : 0.14,
      )

      const picture = pictureIn(from)
      if (!picture || !from?.face) return
      const { face } = from
      const copy = flight.current!
      copy.src = picture.currentSrc || picture.src
      picture.style.visibility = 'hidden'
      gsap.set(poster, { visibility: 'hidden' })
      gsap.set(copy, { left: place.left, top: place.top, width: place.width, height: place.height, autoAlpha: 1 })
      tl.fromTo(
        copy,
        { x: face.left - place.left, y: face.top - place.top, scale: face.width / place.width },
        { x: 0, y: 0, scale: 1, duration: OPEN, ease: 'power3.out' },
        0,
      )
        .set(poster, { clearProps: 'visibility' }, OPEN)
        .to(copy, { autoAlpha: 0, duration: 0.15, ease: 'none' }, OPEN + 0.02)
      return () => {
        picture.style.visibility = ''
      }
    },
    { scope: dialog, dependencies: [show], revertOnUpdate: true },
  )

  const close = () => {
    if (leaving.current) return
    if (prefersStill()) return onClose()
    leaving.current = true
    contextSafe(leave)()
  }

  const leave = () => {
    motion.current?.kill()
    dialog.current!.classList.add('is-closing')
    const tl = gsap.timeline({ onComplete: onClose })
    const el = sheet.current!
    const copy = flight.current!
    const picture = pictureIn(from)
    const home = !turned && from?.el.isConnected ? from.el.getBoundingClientRect() : null
    if (!home || !onScreen(home)) {
      if (picture) picture.style.visibility = ''
      tl.to(copy, { opacity: 0, duration: 0.12 }, 0).to(el, { scale: 0.92, opacity: 0, duration: 0.2, ease: 'power2.in' }, 0)
      return
    }

    const at = middle(el.getBoundingClientRect())
    tl.to(area.current, { opacity: 0, duration: 0.14, ease: 'none' }, 0).to(
      el,
      {
        x: `+=${middle(home).x - at.x}`,
        y: `+=${middle(home).y - at.y}`,
        scale: home.width / el.offsetWidth,
        duration: SHUT,
        ease: 'power2.inOut',
      },
      0,
    ).to(el, { opacity: 0, duration: 0.14, ease: 'none' }, SHUT - 0.15)

    // The poster goes back to its place on the card, unless part of it has been scrolled away here.
    const poster = el.querySelector<HTMLImageElement>('.details__poster')!
    const flying = copy.style.visibility === 'inherit'
    const start = (flying ? copy : poster).getBoundingClientRect()
    const seen = area.current!.getBoundingClientRect()
    if (!picture || !from!.poster || !(flying || (start.top >= seen.top && start.bottom <= seen.bottom))) {
      if (picture) picture.style.visibility = ''
      return
    }
    const face = from!.poster.getBoundingClientRect()
    if (!flying && poster.naturalWidth) copy.src = poster.currentSrc
    picture.style.visibility = 'hidden'
    gsap.set(poster, { visibility: 'hidden' })
    gsap.set(copy, { left: face.left, top: face.top, width: face.width, height: face.height, autoAlpha: 1 })
    tl.fromTo(
      copy,
      { x: start.left - face.left, y: start.top - face.top, scale: start.width / face.width },
      { x: 0, y: 0, scale: 1, duration: SHUT, ease: 'power2.inOut' },
      0,
    )
  }

  return (
    <dialog
      ref={dialog}
      className="popup"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose() // the browser shut it by itself, as it does when Escape is pressed twice
      }}
      onPointerDown={(e) => {
        pressed.current = e.target
      }}
      onClick={(e) => {
        // The dimmed page around it. Not when the press began inside, as it does when words are being selected,
        // and not the second half of a double click on the card.
        if (e.target === dialog.current && pressed.current === dialog.current && e.detail < 2) close()
      }}
    >
      <div className="popup__sheet" ref={sheet}>
        <div className="popup__scroll" ref={area} data-lenis-prevent>
          <button className="close popup__close" type="button" onClick={close} aria-label="Close">
            <CloseIcon />
          </button>
          {children}
        </div>
      </div>
      <img className="popup__flight" ref={flight} alt="" decoding="sync" />
      {note}
    </dialog>
  )
}
