import { createStore } from '../lib/store'
import { genresOf, runOf, seasonName, showById, shows, unpack, type Columns, type Entry, type Show } from './catalogue'
import address from './extras.json?url'

/*
  Later seasons, films, OVAs and specials. They are never suggested, but they can be
  found by searching and from their show. The page doesn't wait for them, nor for the
  Japanese titles of the shows: they come by themselves right after it.
*/

export type Extra = Entry & {
  /** The show it belongs to. */
  of: number
  /** Has no description of its own. */
  bare: boolean
}

type File = Columns & {
  romaji: (string | null)[]
  originals: (string | null)[]
  of: number[]
  season: number[]
  turns: Record<number, number>
  genres: (number[] | 0)[]
  bare: number[]
}

const store = createStore<Extra[]>([])
export const useExtras = store.use
export const currentExtras = store.get

const byId = new Map<number, Extra>()
/** Which part of its season an entry is, for the few where that can't be told from its year and id. */
let turns: File['turns'] = {}
/** A show or an extra. Those of the extras are only known once they are here, so what uses this needs useExtras too. */
export const entryById = (id: number): Show | Extra | undefined => showById(id) ?? byId.get(id)

window.addEventListener('load', async () => {
  try {
    const res = await fetch(address, { priority: 'low' })
    if (!res.ok) return
    const file = (await res.json()) as File
    const bare = new Set(file.bare)
    file.romaji.forEach((title, i) => (shows[i].romaji = title ?? undefined))
    const extras = unpack(file).map((e, i): Extra => {
      const of = file.of[i]
      const part = file.season[i] ? { of, season: file.season[i] } : undefined
      return Object.assign(e, {
        of,
        part,
        run: runOf(e, part),
        genres: file.genres[i] ? genresOf(file.genres[i]) : showById(of)!.genres,
        romaji: file.originals[i] ?? undefined,
        bare: bare.has(e.id),
      })
    })
    for (const e of extras) byId.set(e.id, e)
    turns = file.turns
    store.set(extras)
  } catch {
    // The site works without them.
  }
})

/** All seasons of a show, the first one first. Where a season is two entries, the second is called its part 2. */
export function namedSeasons(show: Show): { entry: Entry; name: string }[] {
  const later: Entry[] = [...shows, ...store.get()].filter((e) => e.part?.of === show.id)
  const turn = (e: Entry) => turns[e.id] ?? 0
  const all = [show, ...later.sort((a, b) => a.part!.season - b.part!.season || turn(a) - turn(b) || (a.year ?? 0) - (b.year ?? 0) || a.id - b.id)]
  const names = all.map(seasonName)
  return all.map((entry, i) => {
    const part = names.slice(0, i + 1).filter((n) => n === names[i]).length
    return { entry, name: part > 1 ? `${names[i]}, part ${part}` : names[i] }
  })
}
