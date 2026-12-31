import file from './catalogue.json'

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
  minutes?: number | null
  /** The whole show, all its seasons together. Known only for the series on our own list. */
  run?: Run
  /** Which season of which show it is, if it isn't the first. */
  part?: { of: number; season: number }
}

/** Open means that there's no end in sight. */
export type Run = { seasons: number; episodes: number; open: boolean }

/** One of the anime on our own list. */
export type Entry = Card & {
  genres: string[]
  /** The one on MyAnimeList, or for the few marked `average` the mean of several sites. */
  score: number | null
  average: boolean
  /** Its Japanese title, if that is another one. Not here from the start, see extras.ts. */
  romaji?: string
}

/** One that is suggested to people. The later seasons, films and other extras of these are in extras.ts. */
export type Show = Entry & {
  moods: Mood[]
  /** 1 calm to 5 overwhelming. */
  intensity: number
  /** 1 light, 2 some heavy moments, 3 seriously dark. */
  dark: number
  level: Level
  themes: string[]
}

/** The files hold columns instead of anime. Words and studios are places in a list, and ids are steps from one to the next. */
export type Columns = {
  step: number[]
  title: string[]
  type: number[]
  episodes: (number | null)[]
  minutes: (number | null)[]
  year: (number | null)[]
  studio: (number | null)[]
  score: (number | null)[]
  poster: string[]
  average: number[]
  airing: number[]
}

const raw = file as unknown as Columns & {
  total: number
  types: string[]
  studios: string[]
  allGenres: string[]
  allMoods: Mood[]
  allThemes: string[]
  genres: number[][]
  moods: number[][]
  intensity: number[]
  dark: number[]
  level: number[]
  themes: number[][]
  runs: Record<number, [seasons: number, episodes: number, open?: 1]>
  later: Record<number, [of: number, season: number]>
  holds: Record<number, number>
}

/** How many anime there are, counting later seasons and extras. */
export const total = raw.total

/** What a show and an extra have in common. */
export function unpack(columns: Columns) {
  const average = new Set(columns.average)
  const airing = new Set(columns.airing)
  let id = 0
  return columns.step.map((step, i) => {
    id += step
    const studio = columns.studio[i]
    return {
      id,
      title: columns.title[i],
      poster: `https://cdn.myanimelist.net/images/anime/${columns.poster[i]}.jpg`,
      year: columns.year[i],
      episodes: columns.episodes[i],
      airing: airing.has(id),
      type: raw.types[columns.type[i]],
      studio: studio === null ? null : raw.studios[studio],
      minutes: columns.minutes[i],
      score: columns.score[i],
      average: average.has(id),
    }
  })
}

export const genresOf = (places: number[]) => places.map((g) => raw.allGenres[g])

/** Of the show itself, or for a later season of the show it belongs to. Films and OVAs don't have seasons. */
export function runOf(s: Card, part?: Card['part']): Run | undefined {
  const [seasons, episodes, open] = raw.runs[part?.of ?? s.id] ?? []
  if (seasons && episodes) return { seasons, episodes, open: Boolean(open) }
  return ['TV', 'ONA'].includes(s.type) && s.episodes && s.episodes > 1 ? { seasons: 1, episodes: s.episodes, open: s.airing! } : undefined
}

export const shows: Show[] = unpack(raw).map((s, i) => {
  const [of, season] = raw.later[s.id] ?? []
  const part = of && season ? { of, season } : undefined
  return Object.assign(s, {
    part,
    run: runOf(s, part),
    genres: genresOf(raw.genres[i]),
    moods: raw.moods[i].map((m) => raw.allMoods[m]),
    intensity: raw.intensity[i],
    dark: raw.dark[i],
    level: (['new', 'some', 'deep'] as const)[raw.level[i]],
    themes: raw.themes[i].map((t) => raw.allThemes[t]),
  })
})

const byId = new Map(shows.map((s) => [s.id, s]))
export const showById = (id: number) => byId.get(id)

export const moodColour = (name: string) => MOODS.find((m) => m.name === name)?.colour ?? '#fff'

/** "mind-bending" to "Mind-bending" */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The number of letters in the longest word, a ☆ being as wide as three. Where there's little room, a title with a very long one is set smaller instead of breaking it. */
export const longestWord = (title: string) => Math.max(...title.split(/[\s-]/).map((w) => w.replace(/[☆★♡♥♪∞]/g, 'mmm').length))

/** "a, b and c" */
export const listOf = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** A single piece of forty minutes or more is one too, wherever it came out. */
export const isFilm = (s: Card) => s.type === 'Movie' || (s.episodes === 1 && (s.minutes ?? 0) >= 40)

/** All seasons together. A later season counts only for itself. */
export const allEpisodes = (s: Card) => (s.part ? s.episodes : (s.run?.episodes ?? s.episodes))

/** Running time of the whole thing, in minutes. */
export const totalMinutes = (s: Show) => (s.minutes ?? 24) * (allEpisodes(s) ?? 12)

export const duration = (min: number) => {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

/** "24", and "1,100+" for a show that is still going. */
export function episodeCount(s: Card) {
  const n = allEpisodes(s) ?? 0
  return s.airing && n >= 100 ? `${(n - (n % 100)).toLocaleString('en')}+` : n.toLocaleString('en')
}

/** Longer than a year and a half of weekly episodes, and nobody has divided it into seasons. */
const LONG_RUN = 78

export function seasonCount({ seasons, episodes, open }: Run) {
  if (seasons > 1) return `${seasons}${open ? '+' : ''} seasons`
  return episodes > LONG_RUN ? 'one long run' : '1 season'
}

/** "Season 2", or "Seasons 7 and 8" where MyAnimeList has several of them as one. */
export function seasonName({ id, part }: Card) {
  const from = part?.season ?? 1
  const to = from + (raw.holds[id] ?? 1) - 1
  return from === to ? `Season ${from}` : `Seasons ${from} ${to - from > 1 ? 'to' : 'and'} ${to}`
}

const SINGLE: Record<string, string> = { TV: 'TV special', ONA: 'Web short' }

/** How long it is: "4 seasons, 89 episodes", "Season 2 of 4, 12 episodes", "1 h 46 min" for a film, "OVA, 6 episodes". */
export function lengthLabel(s: Card) {
  if (isFilm(s)) return s.minutes ? duration(s.minutes * (s.episodes ?? 1)) : 'Film'
  if (s.starts && s.starts >= new Date().toISOString().slice(0, s.starts.length)) return beginning(s.starts)
  const n = allEpisodes(s)
  if (!n) return 'Still airing'
  const episodes = `${episodeCount(s)} episode${n === 1 ? '' : 's'}${s.airing ? ', still airing' : ''}`
  if (s.part) return `${seasonName(s)}${s.run!.open ? '' : ` of ${s.run!.seasons}`}, ${episodes}`
  if (s.run) return cap(`${seasonCount(s.run)}, ${episodes}`)
  if (n === 1 && s.minutes) return `${SINGLE[s.type] ?? s.type}, ${duration(s.minutes)}`
  return ['OVA', 'Special'].includes(s.type) ? `${s.type}, ${episodes}` : episodes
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
