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
  /** Still going with no end in sight, so the number of episodes is only how many there were at the last count. */
  airing?: boolean
  /** The day it begins, or just the month, for a show from the live season list that isn't out yet. */
  starts?: string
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
  minutes: number | null
  /** The one on MyAnimeList, or for the few marked `average` the mean of several sites. */
  score: number | null
  average?: boolean
  romaji?: string
}

export const shows = raw.shows as unknown as Show[]

const byId = new Map(shows.map((s) => [s.id, s]))
export const showById = (id: number) => byId.get(id)

export const moodColour = (name: string) => MOODS.find((m) => m.name === name)?.colour ?? '#fff'

/** "mind-bending" to "Mind-bending" */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The number of letters in the longest word. Where there's little room, a title with a very long one is set smaller instead of breaking it. */
export const longestWord = (title: string) => Math.max(...title.split(/[\s-]/).map((w) => w.length))

/** "a, b and c" */
export const listOf = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** A single piece of forty minutes or more is one too, wherever it came out. */
export const isFilm = (s: Card & { minutes?: number | null }) =>
  s.type === 'Movie' || (s.episodes === 1 && (s.minutes ?? 0) >= 40)

/** Running time of the whole thing, in minutes. */
export const totalMinutes = (s: Show) => (s.minutes ?? 24) * (s.episodes ?? 12)

export const duration = (min: number) => {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

/** "24", and "1,100+" for a show that is still going. */
export function episodeCount({ episodes, airing }: Card) {
  const n = episodes ?? 0
  return airing && n >= 100 ? `${(n - (n % 100)).toLocaleString('en')}+` : n.toLocaleString('en')
}

export function lengthLabel(s: Card & { minutes?: number | null }) {
  if (isFilm(s)) return s.minutes ? duration(s.minutes * (s.episodes ?? 1)) : 'Film'
  if (s.starts && s.starts >= new Date().toISOString().slice(0, s.starts.length)) return beginning(s.starts)
  if (!s.episodes) return 'Still airing'
  return `${episodeCount(s)} episode${s.episodes === 1 ? '' : 's'}${s.airing ? ', still airing' : ''}`
}

/** "Starts 10 January", or "Starts in January" when the day isn't known. */
function beginning(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const said = new Date(year, month - 1, day || 1).toLocaleDateString('en-GB', { day: day ? 'numeric' : undefined, month: 'long' })
  return `Starts ${day ? '' : 'in '}${said}`
}

/** MyAnimeList keeps a larger copy of every poster next to the normal one. From AniList we have the large one to begin with. */
export const largePoster = (url: string) => (url.includes('myanimelist') ? url.replace(/l?\.(jpg|webp)$/, 'l.$1') : url)
export const smallPoster = (url: string) =>
  url.includes('myanimelist') ? url.replace(/l\.(jpg|webp)$/, '.$1') : url.replace('/cover/large/', '/cover/medium/')
