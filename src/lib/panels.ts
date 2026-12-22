import type { Card } from '../data/catalogue'
import { surprise } from './match'
import { createStore } from './store'

/** The panels that slide in over the page, the topmost last. */
export type PanelState = { kind: 'show'; card: Card; surprise?: boolean } | { kind: 'watchlist' }

const stack = createStore<PanelState[]>([])
export const usePanels = stack.use

export const openWatchlist = () => stack.set([...stack.get(), { kind: 'watchlist' }])
export const openShow = (card: Card) => stack.set([...stack.get(), { kind: 'show', card }])
export const closePanel = () => stack.set(stack.get().slice(0, -1))

/** Swaps what the open panel shows, for following "more like this" from show to show. */
export const turnTo = (card: Card) => stack.set([...stack.get().slice(0, -1), { kind: 'show', card }])

export function surpriseMe() {
  const open = stack.get()
  const top = open[open.length - 1]
  const again = top?.kind === 'show' && top.surprise
  const card = surprise(again ? top.card.id : undefined)
  stack.set([...(again ? open.slice(0, -1) : open), { kind: 'show', card, surprise: true }])
}
