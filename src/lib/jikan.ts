import type { Card } from '../data/catalogue'

/*
  Live facts from MyAnimeList through the free Jikan API, asked for by the
  visitor's own browser. Everything here can fail; callers always have
  something else to show.
*/

const BASE = 'https://api.jikan.moe/v4'

type JikanAnime = {
  mal_id: number
  title: string
  title_english: string | null
  type: string | null
  episodes: number | null
  score: number | null
  scored_by: number | null
  rank: number | null
  year: number | null
  aired?: { prop?: { from?: { year: number | null } } }
  synopsis: string | null
  images: { jpg: { image_url: string; large_image_url: string } }
  studios: { name: string }[]
  genres: { name: string }[]
  explicit_genres?: { name: string }[]
  rating: string | null
}

export type LiveShow = Card & { score: number | null; genres: string[]; synopsis: string | null }
export type LiveFacts = { score: number | null; votes: number | null; rank: number | null; synopsis: string | null }

// Jikan allows three requests a second, so they leave one at a time.
let queue: Promise<unknown> = Promise.resolve()

async function get<T>(path: string): Promise<T> {
  const ask = async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(BASE + path, { signal: AbortSignal.timeout(12_000) })
      if (res.ok) return (await res.json()) as T
      if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`Jikan answered ${res.status}`)
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)))
    }
  }
  const mine = queue.then(ask)
  queue = mine.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 350)))
  return mine
}

const facts = new Map<number, LiveFacts>()

export async function liveFacts(id: number): Promise<LiveFacts> {
  const known = facts.get(id)
  if (known) return known
  const { data } = await get<{ data: JikanAnime }>(`/anime/${id}`)
  const found = { score: data.score, votes: data.scored_by, rank: data.rank, synopsis: tidy(data.synopsis) }
  facts.set(id, found)
  return found
}

const KEEP = 'animeradar.season'
const HOUR = 3_600_000
const NOT_HERE = ['Ecchi', 'Erotica', 'Hentai']

/** What is airing now, best rated first. Remembered for an hour. */
export async function thisSeason(): Promise<LiveShow[]> {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as { at: number; shows: LiveShow[] } | null
    if (kept && Date.now() - kept.at < HOUR) return kept.shows
  } catch {
    // Nothing usable kept.
  }
  const { data } = await get<{ data: JikanAnime[] }>('/seasons/now?sfw&filter=tv&limit=25')
  const seen = new Set<number>()
  const shows = data
    .filter((a) => !seen.has(a.mal_id) && seen.add(a.mal_id))
    .filter((a) => !a.rating?.startsWith('Rx') && ![...a.genres, ...(a.explicit_genres ?? [])].some((g) => NOT_HERE.includes(g.name)))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 12)
    .map(
      (a): LiveShow => ({
        id: a.mal_id,
        title: a.title_english ?? a.title,
        poster: a.images.jpg.large_image_url ?? a.images.jpg.image_url,
        year: a.year ?? a.aired?.prop?.from?.year ?? null,
        episodes: a.episodes,
        type: a.type ?? 'TV',
        studio: a.studios[0]?.name ?? null,
        score: a.score,
        genres: a.genres.map((g) => g.name),
        synopsis: tidy(a.synopsis),
      }),
    )
  if (!shows.length) throw new Error('Jikan sent an empty season')
  try {
    sessionStorage.setItem(KEEP, JSON.stringify({ at: Date.now(), shows }))
  } catch {
    // Only a convenience.
  }
  return shows
}

const tidy = (s: string | null) => s?.replace(/\s*\[Written by MAL Rewrite\]\s*$/, '').trim() || null
