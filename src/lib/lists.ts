import { showById, type Card } from '../data/catalogue'
import { entryById } from '../data/extras'
import { createStore } from './store'

/*
  The visitor's three lists, kept in this browser only.
  Later seasons and extras come after the page, and what is only on the live season list
  isn't in the catalogue at all, so the card of those is stored with them.
*/

export type Mark = 'saved' | 'seen' | 'no'
type Entry = { mark: Mark; at: number; card?: Card }
export type Lists = Record<number, Entry>

const KEY = 'animeradar.lists'
const MARKS: Mark[] = ['saved', 'seen', 'no']

function read(): Lists {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    return Object.fromEntries(Object.entries(data as Lists).filter(([, e]) => MARKS.includes(e?.mark)))
  } catch {
    return {} // private mode, or something else wrote nonsense there
  }
}

const store = createStore<Lists>(read())
export const useLists = store.use
export const currentLists = store.get

window.addEventListener('storage', (e) => {
  if (e.key === KEY) store.set(read()) // changed in another tab
})

function put(next: Lists) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage is full or blocked. The lists still work until the tab closes.
  }
  store.set(next)
}

export function setMark(card: Card, mark: Mark | null) {
  const next = { ...store.get() }
  if (mark) {
    const { id, title, poster, year, episodes, starts, type, studio } = card
    next[id] = {
      mark,
      at: Date.now(),
      ...(showById(id) ? {} : { card: { id, title, poster, year, episodes, starts, type, studio } }),
    }
  } else delete next[card.id]
  put(next)
}

/** Puts one show back the way it was, and leaves the others alone. */
export function restore(id: number, entry: Entry | undefined) {
  const next = { ...store.get() }
  if (entry) next[id] = entry
  else delete next[id]
  put(next)
}

/** The cards on one list, newest first. */
export function cardsOn(all: Lists, mark: Mark): Card[] {
  return Object.entries(all)
    .filter(([, e]) => e.mark === mark)
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([id, e]) => entryById(Number(id)) ?? e.card)
    .filter((c): c is Card => Boolean(c))
}
