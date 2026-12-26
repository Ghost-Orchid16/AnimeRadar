import type { Card } from '../data/catalogue'
import { surprise } from './match'
import { createStore } from './store'

/** What was pressed to open a show, and the poster on it. The popup grows out of it and goes back into it. */
export type Origin = { el: Element; box: DOMRect; poster: HTMLElement | null; face: DOMRect | null }

/** What is open over the page, the topmost last. "turned" is a popup that has gone on from the show it was opened for to another. */
export type PanelState =
  | { kind: 'show'; card: Card; from?: Origin; turned?: boolean; surprise?: boolean }
  | { kind: 'watchlist' }

const CARDS = '.card, .match, .neighbour, .seed, .watchlist__items > li, .details__near li, .suggest li'

/** Measured the moment it is pressed: a list of suggestions, for one, is gone right after that. */
function originOf(pressed?: Element): Origin | undefined {
  if (!pressed) return
  const el = pressed.closest(CARDS) ?? pressed
  const poster = el.querySelector<HTMLElement>('.poster, img')
  return { el, box: el.getBoundingClientRect(), poster, face: poster?.getBoundingClientRect() ?? null }
}

const stack = createStore<PanelState[]>([])
export const usePanels = stack.use

export const openWatchlist = () => stack.set([...stack.get(), { kind: 'watchlist' }])
export const openShow = (card: Card, pressed?: Element) =>
  stack.set([...stack.get(), { kind: 'show', card, from: originOf(pressed) }])
export const closePanel = () => stack.set(stack.get().slice(0, -1))

/** Swaps what the open popup shows, for following "more like this" from show to show. */
export const turnTo = (card: Card, pressed?: Element) =>
  stack.set([...stack.get().slice(0, -1), { kind: 'show', card, from: originOf(pressed), turned: true }])

export function surpriseMe(e: { currentTarget: Element }) {
  const open = stack.get()
  const top = open[open.length - 1]
  if (top?.kind === 'show' && top.surprise) {
    stack.set([...open.slice(0, -1), { kind: 'show', card: surprise(top.card.id), turned: true, surprise: true }])
  } else {
    stack.set([...open, { kind: 'show', card: surprise(), from: originOf(e.currentTarget), surprise: true }])
  }
}
