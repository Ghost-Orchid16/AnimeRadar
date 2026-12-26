import { useRef, useState, type ReactNode } from 'react'
import { useModal } from '../hooks/useModal'
import { prefersStill } from '../lib/scroll'
import { CloseIcon } from './Icons'

type Props = { label: string; onClose: () => void; children: ReactNode }

/** A sheet over the page: from the right on a desktop, from below on a phone. */
export function Panel({ label, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)

  useModal(dialog)

  const close = () => (prefersStill() ? onClose() : setClosing(true))

  return (
    <dialog
      ref={dialog}
      className={`panel${closing ? ' is-closing' : ''}`}
      aria-label={label}
      data-lenis-prevent
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose() // the browser shut it by itself, as it does when Escape is pressed twice
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close() // the dimmed page around it
      }}
      onAnimationEnd={(e) => {
        if (closing && e.target === dialog.current) onClose()
      }}
    >
      <div className="panel__sheet">
        <button className="close panel__close" type="button" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
        {children}
      </div>
    </dialog>
  )
}
