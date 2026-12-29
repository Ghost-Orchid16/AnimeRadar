import raw from './catalogue.json'

export const MOODS = [
  { name: 'hype', colour: '#ff8f6b' },
  { name: 'cozy', colour: '#ffd28a' },
  { name: 'emotional', colour: '#ffb3c7' },
  { name: 'dark', colour: '#b3a5d6' },
  { name: 'funny', colour: '#ffe58f' },
  { name: 'mind-bending', colour: '#7fd6ca' },
  { name: 'romantic', colour: '#ff9fb2' },
  { name: 'epic', colour: '#8fc2ff' },
  { name: 'chill', colour: '#a9e6a2' },
] as const

export type Mood = (typeof MOODS)[number]['name']
export type Level = 'new' | 'some' | 'deep'

/** What every poster on the site needs, including shows that only come from the live season list. */
export type Card = {
  id: number
  title: string
  poster: string
  year: number | null
  episodes: number | null
  type: string
  studio: string | null
}

export type Show = Card & {
  genres: string[]
  moods: Mood[]
  /** 1 calm to 5 overwhelming. */
  intensity: number
  /** 1 light, 2 some heavy moments, 3 seriously dark. */
  dark: number
  level: Level
  themes: string[]
  pitch: string
  minutes: number | null
  score: number | null
  popularity: number | null
  romaji?: string
}

export const shows = raw.shows as unknown as Show[]

/** Where the scores came from: MyAnimeList itself, or an average across several databases. */
export const scoresFromMal = raw.source === 'jikan'

const byId = new Map(shows.map((s) => [s.id, s]))
export const showById = (id: number) => byId.get(id)

export const moodColour = (name: string) => MOODS.find((m) => m.name === name)?.colour ?? '#fff'

/** "mind-bending" to "Mind-bending" */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "a, b and c" */
/** The number of letters in the longest word. Where there's little room, a title with a very long one is set smaller instead of breaking it. */
export const longestWord = (title: string) => Math.max(...title.split(/[\s-]/).map((w) => w.length))

export const listOf = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

export const isFilm = (s: Card) => s.type === 'Movie'

/** Running time of the whole thing, in minutes. */
export const totalMinutes = (s: Show) => (s.minutes ?? 24) * (s.episodes ?? 12)

export const duration = (min: number) => {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

export function lengthLabel(s: Card & { minutes?: number | null }) {
  if (isFilm(s)) return s.minutes ? duration(s.minutes * (s.episodes ?? 1)) : 'Film'
  if (!s.episodes) return 'Still airing'
  return `${s.episodes.toLocaleString('en')} episode${s.episodes === 1 ? '' : 's'}`
}

/** MyAnimeList keeps a larger copy of every poster next to the normal one. */
export const largePoster = (url: string) => url.replace(/l?\.(jpg|webp)$/, 'l.$1')
export const smallPoster = (url: string) => url.replace(/l\.(jpg|webp)$/, '.$1')
