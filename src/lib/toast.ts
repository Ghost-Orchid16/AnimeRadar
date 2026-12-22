import type { Card } from '../data/catalogue'
import { currentLists, restore, setMark, type Mark } from './lists'
import { createStore } from './store'

export type Note = { id: number; text: string; undo: () => void }

const note = createStore<Note | null>(null)
export const useNote = note.use
export const clearNote = () => note.set(null)

/** Some titles are a whole sentence. */
const short = (title: string) => (title.length > 50 ? `${title.slice(0, 46).replace(/[\s,:;.!?-]*\s\S*$/, '')}…` : title)

const SAID: Record<Mark, string> = { saved: 'is on your watchlist', seen: 'is marked as seen', no: 'won’t be suggested again' }

/** Changes a list and says so, with a way back. For places where the card then leaves the screen. */
export function markWithNote(card: Card, mark: Mark | null) {
  const before = currentLists()[card.id]
  setMark(card, mark)
  note.set({
    id: Date.now(),
    text: `${short(card.title)} ${mark ? SAID[mark] : 'is off your lists'}.`,
    undo: () => {
      restore(card.id, before)
      note.set(null)
    },
  })
}
