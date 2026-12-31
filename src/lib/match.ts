import { allEpisodes, cap, duration, episodeCount, isFilm, listOf, seasonCount, shows, totalMinutes, type Mood, type Show } from '../data/catalogue'
import { currentLists, type Lists } from './lists'
import { draw, remember, wasShown } from './luck'
import { likenessTo } from './similar'

/*
  Mood Match. Every answered question gives each show a score from 0 to 1, and the
  weighted average of those is its fit. Skipped questions don't count. The percentage
  is 93 parts fit and 6 parts how well loved the show is, which is what separates
  shows that fit equally well. Which of the many good ones are offered is partly luck,
  so the same answers bring up other shows the next time.
*/

export type Length = 'evening' | 'weekend' | 'weeks' | 'long'
export type Experience = 'first' | 'some' | 'lots'
export type Era = 'classic' | '2000s' | '2010s' | '2020s'
export type Darkness = 1 | 2 | 3

export type Answers = {
  moods: Mood[]
  genres: string[]
  length: Length | null
  experience: Experience | null
  era: Era | null
  dark: Darkness | null
}

export const NO_ANSWERS: Answers = { moods: [], genres: [], length: null, experience: null, era: null, dark: null }

export const isBlank = (a: Answers) =>
  !a.moods.length && !a.genres.length && !a.length && !a.experience && !a.era && !a.dark

const WEIGHT = { moods: 3, genres: 2, length: 1.6, dark: 1.5, era: 1.2, experience: 1 }

/**
  How much of a "pick a few" answer is met. Each show lists its moods and genres
  with the main one first, so a trait further down the list counts for a little less.
*/
const portion = (wanted: string[], has: string[]) => {
  const places = wanted.map((w) => has.indexOf(w)).filter((i) => i >= 0)
  if (!places.length) return 0
  const central = places.reduce((n, i) => n + [1, 0.96, 0.88, 0.8][Math.min(i, 3)], 0) / places.length
  const share = places.length === wanted.length ? 1 : wanted.length === 2 ? 0.6 : places.length === 1 ? 0.45 : 0.8
  return central * share
}

export function lengthOf(s: Show): Length {
  if (isFilm(s) || totalMinutes(s) <= 170) return 'evening'
  const n = allEpisodes(s) ?? 12
  return n <= 14 ? 'weekend' : n <= 30 ? 'weeks' : 'long'
}

const LENGTHS: Length[] = ['evening', 'weekend', 'weeks', 'long']
const ERAS: Era[] = ['classic', '2000s', '2010s', '2020s']

export const eraOf = (year: number | null): Era =>
  !year || year >= 2020 ? '2020s' : year >= 2010 ? '2010s' : year >= 2000 ? '2000s' : 'classic'

const step = (order: string[], a: string, b: string) => Math.abs(order.indexOf(a) - order.indexOf(b))

const LEVEL_FIT: Record<Experience, Record<Show['level'], number>> = {
  first: { new: 1, some: 0.4, deep: 0 },
  some: { new: 0.75, some: 1, deep: 0.5 },
  lots: { new: 0.35, some: 0.85, deep: 1 },
}
const DARK_FIT: Record<Darkness, number[]> = { 1: [1, 0.3, 0], 2: [0.75, 1, 0.35], 3: [0.25, 0.7, 1] }

function parts(s: Show, a: Answers): [weight: number, fit: number][] {
  const out: [number, number][] = []
  if (a.moods.length) out.push([WEIGHT.moods, portion(a.moods, s.moods)])
  if (a.genres.length) out.push([WEIGHT.genres, portion(a.genres, s.genres)])
  if (a.length) out.push([WEIGHT.length, [1, 0.4, 0.1, 0][step(LENGTHS, a.length, lengthOf(s))]])
  if (a.experience) out.push([WEIGHT.experience, LEVEL_FIT[a.experience][s.level]])
  if (a.era) out.push([WEIGHT.era, [1, 0.4, 0.1, 0][step(ERAS, a.era, eraOf(s.year))]])
  if (a.dark) out.push([WEIGHT.dark, DARK_FIT[a.dark][s.dark - 1]])
  return out
}

export type Match = { show: Show; percent: number | null; why: string }

/** From 0 for an average score of 6.5 or less, or none at all, to 1 for 9 or more. */
const loved = (s: Show) => Math.min(1, Math.max(0, ((s.score ?? 0) - 6.5) / 2.5))

/** Shows the visitor has already dealt with never come back as a suggestion. */
const fresh = (lists: Lists) => shows.filter((s) => !lists[s.id])

/** So many are shown at once: one big, two beside it, then rows of four. */
export const FIRST = 11

/**
  What the rank has on top of the percentage, at most: something for being well loved,
  and luck. Shows that were among the first ones lately leave their place to others.
  Where nothing was asked for, any good place to begin will do, so luck counts for more.
*/
const LOVED = 0.15
const LUCK = 0.16
const LUCK_IF_BLANK = 0.3
const SHOWN = 0.14

/** How close a show comes to the closest of some others, from 0 for nothing in common to 1. */
const closenessTo = (others: Show[]) => {
  const likeness = others.map(likenessTo)
  return (s: Show) => Math.min(1, Math.max(0, ...likeness.map((to) => to(s))) / 6)
}

export function findMatches(answers: Answers, lists: Lists, limit = 12): Match[] {
  const blank = isBlank(answers)
  const liked = closenessTo(shows.filter((s) => ['saved', 'seen'].includes(lists[s.id]?.mark ?? '')))
  const disliked = closenessTo(shows.filter((s) => lists[s.id]?.mark === 'no'))
  const best = (a: { rank: number }, b: { rank: number }) => b.rank - a.rank

  const ranked = fresh(lists)
    .map((show) => {
      const p = parts(show, answers)
      const total = p.reduce((n, [w]) => n + w, 0)
      // Asking for something light rules out the truly grim, whatever else fits.
      const barred = answers.dark === 1 && show.dark === 3 ? 0.5 : 1
      const fit = total ? (barred * p.reduce((n, [w, f]) => n + w * f, 0)) / total : 0
      const percent = Math.round(fit * 93 + loved(show) * 6)
      const start = blank && show.level === 'new' ? 0.2 : 0
      const luck = Math.random() * (blank ? LUCK_IF_BLANK : LUCK) - (wasShown(show.id) ? SHOWN : 0)
      return { show, percent, rank: percent / 100 + loved(show) * LOVED + start + luck, near: 0 }
    })
    .sort(best)
    .slice(0, 400)
  // Between those that come out nearly equal, the ones closer to the visitor's own taste.
  for (const c of ranked) c.rank += liked(c.show) * 0.03 - disliked(c.show) * 0.05

  // Keep the list varied: a show much like one already picked waits its turn.
  const pool = ranked.sort(best).slice(0, 150)
  const picked: typeof ranked = []
  while (picked.length < limit && pool.length) {
    const next = pool.reduce((a, b) => (b.rank - b.near * 0.07 > a.rank - a.near * 0.07 ? b : a))
    pool.splice(pool.indexOf(next), 1)
    picked.push(next)
    const near = closenessTo([next.show])
    for (const c of pool) c.near = Math.max(c.near, near(c.show))
  }
  // Which ones come first was partly luck, but among those the best fit is on top.
  const byFit = (some: typeof picked) => (blank ? some : some.sort((a, b) => b.percent - a.percent || b.rank - a.rank))

  remember(picked.slice(0, FIRST).map((p) => p.show.id))
  return [...byFit(picked.slice(0, FIRST)), ...byFit(picked.slice(FIRST))].map(({ show, percent }, i) => ({
    show,
    percent: blank ? null : percent,
    why: whyItFits(show, answers, i),
  }))
}

/** One good show at random, for people who don't want to answer anything. */
export function surprise(): Show {
  const pool = fresh(currentLists()).filter((s) => s.level !== 'deep' && (s.score ?? 0) >= 7.4)
  return draw(pool.length ? pool : shows, 1)[0]
}

// ---------- the "why this fits" line

/** Themes as they read inside a sentence. Ones that only describe a style are left out. */
const PHRASE: Record<string, string | null> = {
  gentle: null, surreal: null, episodic: null, 'slow and bleak': null, 'short and complete': null, 'hand-drawn': null,
  noir: null, deadpan: null, western: null, symbolism: null, slapstick: null, parody: null, anthology: null,
  'computer animation': null, 'sheer spectacle': null, 'experimental art': null, 'beautiful art': null, 'big city': null,
  'great music': 'great music', 'witty talk': 'sharp talk', 'small town': 'a small town', countryside: 'country life',
  'school club': 'a school club', 'school life': 'school life', 'sports team': 'a team', underdog: 'an underdog',
  antihero: 'an antihero', 'reluctant hero': 'a reluctant hero', tournament: 'a tournament', 'long journey': 'a long journey',
  'road trip': 'a road trip', 'rescue mission': 'a rescue', 'treasure hunt': 'a treasure hunt', heist: 'a heist',
  'time loop': 'a time loop', 'slow mystery': 'a slow-burning mystery', 'cat and mouse': 'a game of cat and mouse',
  'body swap': 'a body swap', 'battle royale': 'a fight to the last one standing', 'end of the world': 'the end of the world',
  'slow-burn romance': 'a slow-burn romance', 'coming of age': 'growing up', 'another world': 'life in another world',
  bodyguard: 'a bodyguard', 'fairy tale': 'a fairy tale', 'family saga': 'a family saga', 'ensemble cast': 'a big cast',
  workplace: 'working life', 'magic school': 'a school for magic', 'royal court': 'life at court', geniuses: 'very clever people',
  'rich and poor': 'the gap between rich and poor', 'clever magic': 'clever magic', escape: 'an escape',
  apprenticeship: 'learning a trade', 'opposites attract': 'opposites attracting', 'gentle spirits': 'gentle spirits',
  'geek life': 'geek life', 'making amends': 'making amends', 'kingdom building': 'building a kingdom', revolution: 'a revolution',
  rebellion: 'a rebellion', conspiracy: 'a conspiracy', 'post-apocalypse': 'a ruined world', dystopia: 'a broken future', internet: 'the early internet',
  mentors: 'a good teacher', childhood: 'being a kid', Miyazaki: null, legends: 'legendary heroes',
  villainess: 'a villainess', 'non-human hero': 'a hero who isn’t human', 'love triangle': 'a love triangle', disaster: 'a disaster',
}

const phrases = (s: Show) =>
  s.themes.map((t) => (t in PHRASE ? PHRASE[t] : t)).filter((t): t is string => Boolean(t)).slice(0, 2)

function whyItFits(s: Show, a: Answers, i: number): string {
  const moods = a.moods.filter((m) => s.moods.includes(m))
  const missing = a.moods.filter((m) => !s.moods.includes(m))
  const genres = a.genres.filter((g) => s.genres.includes(g))
  const about = listOf(phrases(s))
  const out: string[] = []

  if (moods.length && missing.length) {
    out.push(`It’s ${listOf(moods)}, as you asked, and less ${listOf(missing)}.`)
    if (about) out.push(`Expect ${about}.`)
  } else if (moods.length) {
    const m = listOf(moods)
    out.push(
      about
        ? [
            `${cap(m)}, just as you asked, and built around ${about}.`,
            `You wanted ${m}. You get that here, along with ${about}.`,
            `It’s ${m} from the start, and there’s plenty of ${about}.`,
            `A safe pick if you want ${m}, with ${about} on top.`,
          ][i % 4]
        : `${cap(m)}, just as you asked.`,
    )
  } else if (genres.length) {
    out.push(about ? `You asked for ${listOf(genres).toLowerCase()}, and this has it, plus ${about}.` : `You asked for ${listOf(genres).toLowerCase()}, and this has it.`)
  } else if (missing.length || a.genres.length) {
    const miss = missing.length ? `It isn’t quite ${listOf(missing)}` : `It’s outside the ${a.genres.length > 1 ? 'genres' : 'genre'} you picked`
    out.push(`${miss}${about ? `, but it’s a fine one for ${about}` : ''}.`)
  } else if (about) {
    out.push([`A good one for ${about}.`, `Come for ${about}.`, `Mostly it’s about ${about}.`][i % 3])
  }

  const note = practical(s, a)
  if (note) out.push(note)
  return out.join(' ')
}

/** One practical remark: first anything that doesn't fit, then something useful. */
function practical(s: Show, a: Answers): string | null {
  const one = allEpisodes(s) === 1
  const n = `${episodeCount(s)} episode${one ? '' : 's'}${!s.part && s.run && s.run.seasons > 1 ? ` in ${seasonCount(s.run)}` : ''}`
  if (a.dark && a.dark < s.dark) return s.dark === 3 ? 'Be warned, it gets very dark.' : 'It does have a few heavy moments.'
  if (a.genres.length && a.moods.some((m) => s.moods.includes(m)) && !a.genres.some((g) => s.genres.includes(g)))
    return `It’s outside the ${a.genres.length > 1 ? 'genres' : 'genre'} you picked, though.`
  if (a.length && a.length !== lengthOf(s)) {
    if (isFilm(s)) return `It’s a film, so shorter than you had in mind.`
    const longer = LENGTHS.indexOf(lengthOf(s)) > LENGTHS.indexOf(a.length)
    return `At ${n} it’s ${longer ? 'longer' : 'shorter'} than you had in mind.`
  }
  if (a.era && a.era !== eraOf(s.year)) return `It’s from ${s.year}, a little outside the years you picked.`
  if (a.experience === 'first' && s.level !== 'new') return 'It asks for a bit of patience if it’s your first.'
  if (a.length === 'evening') return `It’s all over in ${duration(totalMinutes(s))}.`
  if (a.length === 'weekend') return `${n}, so a weekend covers it.`
  if (a.length === 'weeks') return `${n} should last you a few weeks.`
  if (a.length === 'long') return `With ${n}, it’ll keep you company for a good while.`
  if (a.experience === 'first' && s.level === 'new') return 'A very good place to start.'
  if (a.experience === 'lots' && s.level === 'deep') return 'There’s a fair chance you haven’t seen it.'
  return null
}
