import type { Card } from '../data/catalogue'

/*
  This season's shows, from AniList, asked for by the visitor's own browser.
  It can fail at any time; callers always have something else to show.
*/

const ANILIST = 'https://graphql.anilist.co'

type Media = {
  idMal: number | null
  title: { english: string | null; romaji: string }
  coverImage: { extraLarge: string }
  status: string
  startDate: { year: number | null; month: number | null; day: number | null }
  episodes: number | null
  averageScore: number | null
  genres: string[]
  studios: { nodes: { name: string }[] }
  description: string | null
  siteUrl: string
}

const FIELDS = `idMal title { english romaji } coverImage { extraLarge } status startDate { year month day } episodes
  averageScore genres studios(isMain: true) { nodes { name } } description siteUrl`

/** The score is out of ten. The page is the show's own on AniList. */
export type LiveShow = Card & { score: number | null; genres: string[]; synopsis: string | null; page: string }

async function ask<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(ANILIST, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(6000),
  })
  if (!res.ok) throw new Error(`AniList answered ${res.status}`)
  return ((await res.json()) as { data: T }).data
}

const liveShow = ({ startDate: { year, month, day }, ...a }: Media): LiveShow => ({
  id: a.idMal!, // the lists and the catalogue go by MyAnimeList's numbers
  title: a.title.english ?? a.title.romaji,
  poster: a.coverImage.extraLarge,
  year,
  episodes: a.episodes,
  starts:
    a.status === 'NOT_YET_RELEASED' && year && month
      ? [year, month, day].filter(Boolean).map((n) => String(n).padStart(2, '0')).join('-')
      : undefined,
  type: 'TV',
  studio: a.studios.nodes[0]?.name ?? null,
  score: a.averageScore && a.averageScore / 10,
  genres: a.genres,
  synopsis: plainText(a.description),
  page: a.siteUrl,
})

/** Their descriptions come with a little HTML in them. */
const plainText = (html: string | null) =>
  new DOMParser()
    .parseFromString((html ?? '').replace(/\s*<br\s*\/?>\s*/gi, '\n'), 'text/html')
    .body.textContent.trim() || null

const KEEP = 'animeradar.season'
const HOUR = 3_600_000
const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL']

/** Of the season's 25 best-known shows the twelve with the best ratings. Remembered for an hour. */
export async function thisSeason(): Promise<LiveShow[]> {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as { at: number; shows: LiveShow[] } | null
    if (kept && Date.now() - kept.at < HOUR) return kept.shows
  } catch {
    // Nothing usable kept.
  }
  const today = new Date()
  const { Page } = await ask<{ Page: { media: Media[] } }>(
    `query ($season: MediaSeason, $year: Int) {
      Page(perPage: 25) {
        media(season: $season, seasonYear: $year, type: ANIME, format: TV, isAdult: false, genre_not_in: ["Ecchi"], sort: POPULARITY_DESC) {
          ${FIELDS}
        }
      }
    }`,
    { season: SEASONS[Math.floor(today.getMonth() / 3)], year: today.getFullYear() },
  )
  const shows = Page.media
    .filter((a) => a.idMal)
    .map(liveShow)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)) // at the start of a season nothing is rated, and the best known come first
    .slice(0, 12)
  if (!shows.length) throw new Error('AniList sent an empty season')
  try {
    sessionStorage.setItem(KEEP, JSON.stringify({ at: Date.now(), shows }))
  } catch {
    // Only a convenience.
  }
  return shows
}

/** One show by its number on MyAnimeList, for a card that was saved from an earlier season. */
export const oneShow = async (id: number) =>
  liveShow((await ask<{ Media: Media }>(`query ($id: Int) { Media(idMal: $id, type: ANIME) { ${FIELDS} } }`, { id })).Media)
