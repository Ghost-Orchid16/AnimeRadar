import { cap, shows, type Show } from '../data/catalogue'
import { currentExtras, type Extra } from '../data/extras'

/*
  "More like this": what two shows share, weighted so that a rare thing in common
  (say, ballet) counts for more than a common one (say, drama).
*/

const count = (pick: (s: Show) => string[]) => {
  const n = new Map<string, number>()
  for (const s of shows) for (const x of pick(s)) n.set(x, (n.get(x) ?? 0) + 1)
  return n
}
const themeCount = count((s) => s.themes)
const genreCount = count((s) => s.genres)
const rarity = (n: number) => Math.log(1 + shows.length / n) / Math.log(1 + shows.length)

const shared = (a: string[], b: string[]) => a.filter((x) => b.includes(x))

export function likeness(a: Show, b: Show): number {
  if (a.id === b.id) return 0
  const themes = shared(a.themes, b.themes).reduce((n, t) => n + 0.35 + rarity(themeCount.get(t)!), 0)
  const moods = shared(a.moods, b.moods).length / Math.max(a.moods.length, b.moods.length)
  const genres = shared(a.genres, b.genres).reduce((n, g) => n + rarity(genreCount.get(g)!), 0)
  const tone = 1 - (Math.abs(a.intensity - b.intensity) / 4 + Math.abs(a.dark - b.dark) / 2) / 2
  const studio = a.studio && a.studio === b.studio ? 0.25 : 0
  return themes * 1.15 + moods * 1.2 + genres * 0.7 + tone * 0.8 + studio
}

export type Neighbour = { show: Show; traits: string[] }

/** The closest shows in the catalogue, each with the traits it has in common. */
export function neighboursOf(seed: Show, limit = 6): Neighbour[] {
  return shows
    .filter((s) => s.id !== seed.id)
    .map((show) => ({ show, near: likeness(seed, show) + ((show.score ?? 6) - 7.5) * 0.08 }))
    .sort((a, b) => b.near - a.near)
    .slice(0, limit)
    .map(({ show }) => ({ show, traits: sharedTraits(seed, show) }))
}

export function sharedTraits(a: Show, b: Show, max = 4): string[] {
  const themes = shared(a.themes, b.themes).sort((x, y) => themeCount.get(x)! - themeCount.get(y)!)
  const moods = shared(a.moods, b.moods)
  const genres = shared(a.genres, b.genres).sort((x, y) => genreCount.get(x)! - genreCount.get(y)!)
  const studio = a.studio && a.studio === b.studio ? [`Both by ${a.studio}`] : []
  return [...new Set([...themes, ...studio, ...moods, ...genres].map(cap))].slice(0, max)
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

type Row = { entry: Show | Extra; names: string[]; place: number }

/** What comes first among titles that fit equally well: the well-known shows, the others, then their seasons in order, then extras. */
const place = (e: Show | Extra) => ('level' in e ? ['new', 'some', 'deep'].indexOf(e.level) : (e.part?.season ?? 1000) + 3)

let index: Row[] = []
let indexed: Extra[] | null = null

/** Worked out when somebody begins to search, and again once the extras are here. */
function prepare() {
  const extras = currentExtras()
  if (indexed === extras) return
  indexed = extras
  index = [...shows, ...extras].map((entry) => ({
    entry,
    names: [entry.title, entry.romaji].filter((t) => t !== undefined).map((t) => ` ${plain(t)}`),
    place: place(entry),
  }))
}

/**
  Finds an anime by its English or Japanese title. The very title that was typed comes
  first, then shows before extras, and of those the titles that start with the words.
*/
export function search(query: string, limit = 6): (Show | Extra)[] {
  const q = plain(query)
  if (!q) return []
  prepare()
  const words = q.split(' ').map((w) => ` ${w}`)
  const fit = (n: string) => {
    if (n.startsWith(` ${q}`)) return n.length === q.length + 1 ? 9 : 3
    if (n.includes(` ${q}`)) return 2
    return words.every((w) => n.includes(w)) ? 1 : 0
  }
  const found = (rate: (name: string) => number) =>
    index
      .flatMap((row) => {
        const best = Math.max(...row.names.map(rate))
        return best ? [{ ...row, best: 'level' in row.entry ? best + 3 : best }] : []
      })
      .sort((a, b) => b.best - a.best || a.place - b.place || (a.entry.part ? a.entry.id - b.entry.id : (b.entry.score ?? 0) - (a.entry.score ?? 0)))
      .map((x) => x.entry)
  const first = found(fit)
  if (first.length >= limit || q.length < 3) return first.slice(0, limit)
  // Then titles with the words inside of others, or written with a space somewhere else.
  const spaced = new RegExp(` ${[...q.replaceAll(' ', '')].join(' ?')}`)
  const loose = found((n) => Number(n.includes(q) || spaced.test(n)))
  return [...new Set([...first, ...loose])].slice(0, limit)
}
