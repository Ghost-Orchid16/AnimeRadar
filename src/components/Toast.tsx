import { useEffect, useState } from 'react'
import { clearNote, useNote } from '../lib/toast'

/** Says what just happened to a list, and offers a way back. Waits while someone is reaching for it. */
export function Toast() {
  const note = useNote()
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (!note || held) return
    const t = window.setTimeout(clearNote, 8000)
    return () => window.clearTimeout(t)
  }, [note, held])

  return (
    <div
      className="toast-area"
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {note && (
        <div className="toast" key={note.id}>
          <p>{note.text}</p>
          <button
            className="btn btn--text"
            type="button"
            onClick={() => {
              setHeld(false)
              note.undo()
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  )
}
