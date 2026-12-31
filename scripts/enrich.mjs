/*
  Builds everything the site knows about its 10,000 anime, from three lists in catalogue/:

    picks.txt      the shows, with genres, moods, themes and a description of each
    extras.txt     later seasons, films and other extras, and the show each of them belongs to
    seasons.txt    which entries are the seasons of one show

    npm run enrich                                             downloads what it needs
    npm run enrich -- --facts FILE.csv --posters FILE.json     uses copies you already have

  Two public collections know the rest. Every entry is looked up in both by its MyAnimeList id:
  - https://github.com/LeoRigasaki/Anime-dataset, a daily copy of MyAnimeList's own numbers:
    episodes, year, studio and score;
  - https://github.com/manami-project/anime-offline-database: posters and other titles, and the
    numbers of the entries the first one doesn't have.

  Every id is checked: if the title behind it isn't the one named in the list,
  the script lists the mismatches and writes nothing.

  It writes to src/data/:
    catalogue.json    the shows. The page waits for this one, so it holds only what it needs to begin
    extras.json       comes right after it: Japanese titles, later seasons and extras
    pitches/          the descriptions, spread over 64 files. Each is fetched when somebody wants to read it
*/
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LISTS = path.join(ROOT, 'catalogue')
const DATA = path.join(ROOT, 'src/data')
const CACHE = path.join(ROOT, 'node_modules/.cache/animeradar')
const FACTS = 'https://raw.githubusercontent.com/LeoRigasaki/Anime-dataset/main/data/raw/anime_seasonal_'
const POSTERS =
  'https://github.com/manami-project/anime-offline-database/releases/latest/download/anime-offline-database-minified.json'

const MOODS = ['hype', 'cozy', 'emotional', 'dark', 'funny', 'mind-bending', 'romantic', 'epic', 'chill']
const LEVELS = ['new', 'some', 'deep']
const FILES = 64 // of descriptions. src/data/pitches.ts counts on this number

// ---------- the three lists

const problems = []

/** The lines of a list as cells, without comments and empty lines. */
const rowsOf = (name, text) =>
  text.split('\n').flatMap((raw, i) => {
    const line = raw.trim()
    return line && !line.startsWith('#') ? [{ at: `${name} line ${i + 1}`, cells: line.split(' | ').map((c) => c.trim()) }] : []
  })

/** Straight quotes in the text file, proper ones on the site. */
const typeset = (s) =>
  s.replace(/(^|[\s(])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(“])'/g, '$1‘').replace(/'/g, '’')

const words = (cell = '') => cell.split(',').map((w) => w.trim()).filter(Boolean)

const seen = new Set()
function idFrom(cell, at) {
  const id = Number(cell)
  if (!Number.isInteger(id) || id < 1) problems.push(`${at}: "${cell}" is not a MyAnimeList id`)
  if (seen.has(id)) problems.push(`${at}: id ${id} is listed twice`)
  seen.add(id)
  return id
}

/** id | title | genres | moods | intensity | darkness | level | themes | pitch */
const parsePicks = (text) =>
  rowsOf('picks.txt', text).flatMap(({ at, cells }) => {
    if (cells.length !== 9) {
      problems.push(`${at}: expected 9 fields, found ${cells.length}`)
      return []
    }
    const [id, title, genres, moods, intensity, dark, level, themes, pitch] = cells
    const pick = {
      id: idFrom(id, at),
      title,
      genres: words(genres),
      moods: words(moods),
      intensity: Number(intensity),
      dark: Number(dark),
      level,
      themes: words(themes),
      pitch: typeset(pitch),
    }
    for (const m of pick.moods) if (!MOODS.includes(m)) problems.push(`${at}: unknown mood "${m}"`)
    if (!(pick.intensity >= 1 && pick.intensity <= 5)) problems.push(`${at}: intensity must be 1 to 5`)
    if (!(pick.dark >= 1 && pick.dark <= 3)) problems.push(`${at}: darkness must be 1 to 3`)
    if (!LEVELS.includes(level)) problems.push(`${at}: level must be one of ${LEVELS.join(', ')}`)
    return [pick]
  })

/** id | title for a season, and id | title | id of the show | genres | pitch for the others. Not all of them have a pitch. */
const parseExtras = (text) =>
  rowsOf('extras.txt', text).map(({ at, cells: [id, title, of, genres, pitch, ...more] }) => {
    if (!title || more.length || (of && !genres)) problems.push(`${at}: expected 2, 4 or 5 fields`)
    return { at, id: idFrom(id, at), title, of: of ? Number(of) : undefined, genres: words(genres), pitch: pitch && typeset(pitch) }
  })

/** title | season 1 | season 2 … A season in two halves is 1 + 2, and an entry that holds five seasons is 1 x5. */
const parseSeasons = (text) =>
  rowsOf('seasons.txt', text).map(({ at, cells: [title, ...cells] }) => {
    let number = 1
    let open = false
    const entries = cells.flatMap((cell) => {
      const [, ids, holds, plus] = /^(\d+(?: \+ \d+)*)(?: x(\d+)(\+?))?$/.exec(cell) ?? []
      if (!ids) {
        problems.push(`${at}: can't read "${cell}"`)
        return []
      }
      const season = number
      number += Number(holds ?? 1)
      open ||= Boolean(plus)
      return ids.split(' + ').map((id) => ({ id: Number(id), season, holds: Number(holds ?? 1) }))
    })
    return { at, title, entries, count: number - 1, open }
  })

// ---------- does the id really belong to that title?

const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')

/** The same title, or one that only goes on after it. Short ones have to be the same. */
function titleMatches(wanted, names, short = 6) {
  const w = plain(wanted)
  return names.some((n) => {
    const p = plain(n)
    return p === w || (w.length > short && p.length > short && (p.startsWith(w) || w.startsWith(p)))
  })
}

// ---------- source one: MyAnimeList's numbers

/** Studios that go by another name today. */
const FORMER_NAMES = { 'Tokyo Movie Shinsha': 'TMS Entertainment', 'Bones Film': 'Bones' }

const TYPES = { tv: 'TV', movie: 'Movie', ova: 'OVA', ona: 'ONA', special: 'Special', tv_special: 'Special' }

/** The rows of a CSV file, as objects with the names from its first line. */
function parseCsv(text) {
  const rows = [[]]
  for (const [, quoted, bare, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? bare)
    if (end !== ',') rows.push([])
  }
  const [names, ...rest] = rows.filter((r) => r.length > 1)
  return rest.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i]])))
}

/** The newest file is a day or two old at most, and has its date in its name. */
async function newestFacts() {
  for (let ago = 0; ago < 14; ago++) {
    const day = new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)
    const res = await fetch(`${FACTS}${day.replaceAll('-', '')}.csv`)
    if (res.ok) return { text: await res.text(), updated: day }
  }
  throw new Error('no file from the last two weeks')
}

function factsFrom(text) {
  return new Map(
    parseCsv(text).map((a) => [
      Number(a.anime_id),
      {
        names: [a.title, a.english_title],
        type: TYPES[a.type] ?? a.type,
        episodes: Number(a.episodes) || null,
        airing: (a.status === 'currently_airing' && !Number(a.episodes)) || undefined, // with no end in sight
        minutes: Math.floor(Number(a.duration) / 60) || null,
        year: Number(a.start_date.slice(0, 4)) || null,
        studio: FORMER_NAMES[a.studios.split(';')[0]] ?? (a.studios.split(';')[0].replace("'", '’') || null),
        score: Number(a.score) || null,
      },
    ]),
  )
}

// ---------- source two: anime-offline-database

const STUDIO_NAMES = {
  'a-1 pictures': 'A-1 Pictures',
  '8 bit': '8bit', '8-bit': '8bit', '8bit': '8bit',
  '3xcube': '3xCube',
  'ajiado': 'Ajia-do', 'ajia-do': 'Ajia-do',
  'a.c.g.t.': 'A.C.G.T.', acgt: 'A.C.G.T.',
  'bones film': 'Bones',
  'brain’s base': 'Brain’s Base', "brain's base": 'Brain’s Base',
  cloverworks: 'CloverWorks',
  'comix wave films': 'CoMix Wave Films',
  cygamespictures: 'CygamesPictures', cypic: 'CygamesPictures',
  'dōga kōbō': 'Doga Kobo',
  engi: 'ENGI',
  'feel.': 'feel.',
  'gone-zo': 'Gonzo',
  'group tac': 'Group TAC',
  'j.c. staff': 'J.C.Staff', 'j.c.staff': 'J.C.Staff',
  mappa: 'MAPPA',
  olm: 'OLM', 'oriental light and magic': 'OLM',
  'p.a. works': 'P.A. Works', 'p.a.works': 'P.A. Works',
  'production i.g': 'Production I.G', 'production i.g.': 'Production I.G',
  'radix ace entertainment': 'Radix',
  'science saru': 'Science SARU',
  'studio 4°c': 'Studio 4°C', 'studio4°c': 'Studio 4°C',
  'studio voln': 'Studio VOLN',
  'tms entertainment': 'TMS Entertainment', 'tokyo movie shinsha': 'TMS Entertainment',
  troyca: 'TROYCA',
  ufotable: 'ufotable',
}

function studioName(raw) {
  if (!raw) return null
  const base = raw.replace(/,?\s*(co\.?,?\s*ltd\.?|inc\.?|k\.k\.?|corp\.?|ltd\.?)/g, '').replace(/[ ,]+$/, '')
  return STUDIO_NAMES[base] ?? base.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase())
}

async function fromOfflineDatabase(ids, file) {
  let source = file
  if (!source) {
    source = path.join(CACHE, 'anime-offline-database.json')
    if (!existsSync(source)) {
      console.log('Downloading the posters’ database (about 60 MB)')
      const res = await fetch(POSTERS)
      if (!res.ok) throw new Error(`The download answered ${res.status}`)
      await mkdir(CACHE, { recursive: true })
      await writeFile(source, Buffer.from(await res.arrayBuffer()))
    }
  }
  const db = JSON.parse(await readFile(source, 'utf8'))
  const found = new Map()
  for (const a of db.data) {
    const id = a.sources.map((s) => Number(/^https:\/\/myanimelist\.net\/anime\/(\d+)$/.exec(s)?.[1])).find((n) => ids.has(n))
    if (!id) continue
    found.set(id, {
      names: [a.title, ...a.synonyms],
      poster: a.picture,
      type: TYPES[a.type.toLowerCase()] ?? a.type,
      episodes: a.episodes || null,
      airing: a.status === 'ONGOING' || undefined,
      minutes: a.duration ? Math.floor(a.duration.value / 60) : null,
      year: a.animeSeason.year ?? null,
      studio: studioName(a.studios[0]),
      score: a.score ? Math.round(a.score.arithmeticMean * 10) / 10 : null,
      average: true, // across several sites, so it isn't MyAnimeList's own
    })
  }
  return { found, updated: db.lastUpdate }
}

// ---------- do the lists fit together?

const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const list = (name) => readFile(path.join(LISTS, name), 'utf8')

const picks = parsePicks(await list('picks.txt'))
const extras = parseExtras(await list('extras.txt'))
const runs = parseSeasons(await list('seasons.txt'))
const corrections = JSON.parse(await list('corrections.json'))
console.log(`${picks.length} shows and ${extras.length} extras in the lists`)

const showById = new Map(picks.map((p) => [p.id, p]))
const place = new Map() // where the seasons after the first belong
const holds = {} // the entries that are more than one season of a show, and how many
for (const { at, title, entries, ...run } of runs) {
  const show = showById.get(entries[0]?.id)
  if (show?.title !== title) problems.push(`${at}: "${title}" should begin with its first season from picks.txt`)
  else show.run = { ...run, ids: entries.map((e) => e.id) }
  for (const { id, season } of entries.slice(1)) {
    if (!seen.has(id) || place.has(id)) problems.push(`${at}: ${id} is ${place.has(id) ? 'in another line as well' : 'in none of the lists'}`)
    place.set(id, { of: entries[0].id, season })
  }
  if (entries.length > 1) for (const e of entries) if (e.holds > 1) holds[e.id] = e.holds
}
for (const e of extras) {
  if (place.has(e.id) === Boolean(e.of)) problems.push(`${e.at}: needs either a show it belongs to or a place in seasons.txt`)
  Object.assign(e, place.get(e.id))
  if (!showById.has(e.of)) problems.push(`${e.at}: belongs to ${e.of}, which isn't in picks.txt`)
}
if (problems.length) throw new Error(`Please fix these first:\n  ${problems.join('\n  ')}`)

// ---------- put it together

const offline = await fromOfflineDatabase(seen, option('--posters'))
let { updated } = offline
let facts = new Map()
try {
  const file = option('--facts')
  const newest = file
    ? { text: await readFile(file, 'utf8'), updated: /(\d{4})(\d\d)(\d\d)\.csv$/.exec(file)?.slice(1).join('-') ?? updated }
    : await newestFacts()
  facts = factsFrom(newest.text)
  updated = newest.updated
} catch (err) {
  console.warn(`MyAnimeList's numbers can't be had (${err.message}), so all of them are averages across several sites.`)
}

const namesOf = (id) => [...(facts.get(id)?.names ?? []), ...(offline.found.get(id)?.names ?? [])]
const wrong = []
for (const entry of [...picks, ...extras]) {
  const { id, title, of } = entry
  const spare = offline.found.get(id)
  const own = facts.get(id)
  if (!spare) {
    wrong.push(`${id}: no such id (wanted "${title}")`)
    continue
  }
  const names = namesOf(id)
  // A later season often has a title made from the show's.
  if (!titleMatches(title, names) && !(of && namesOf(of).some((n) => titleMatches(n, names, 4)))) wrong.push(`${id}: is "${names[0]}", not "${title}"`)
  Object.assign(entry, own ?? spare, {
    poster: /anime\/(.+)\.jpg$/.exec(spare.poster)[1],
    episodes: own?.episodes ?? spare.episodes, // a show still on air has as many as were counted last
    // The Japanese title helps people who search for "Shingeki no Kyojin".
    romaji: plain(names[0]) === plain(title) ? null : names[0],
    ...corrections[id],
  })
}
if (wrong.length) {
  console.error(`\nThese ids don't match, so nothing was written:\n  ${wrong.join('\n  ')}`)
  process.exit(1)
}

/** Every word that is used, the most common first. The columns hold only its place in here. */
function dictionary(rows, key) {
  const uses = new Map()
  for (const word of rows.flatMap((r) => r[key] ?? [])) uses.set(word, (uses.get(word) ?? 0) + 1)
  const all = [...uses.keys()].sort((a, b) => uses.get(b) - uses.get(a))
  const at = new Map(all.map((w, i) => [w, i]))
  return { all, code: (r) => (Array.isArray(r[key]) ? r[key].map((w) => at.get(w)) : (at.get(r[key]) ?? null)) }
}

/** Column by column instead of show by show, which takes far less room. One line each. */
const written = (value) =>
  `{\n${Object.entries(value)
    .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n')}\n}\n`
const column = (rows, key) => rows.map((r) => r[key] ?? null)
const idsWith = (rows, key) => rows.filter((r) => r[key]).map((r) => r.id)

picks.sort((a, b) => a.id - b.id)
extras.sort((a, b) => a.id - b.id)
const all = [...picks, ...extras]
const types = dictionary(all, 'type')
const studios = dictionary(all, 'studio')
const genres = dictionary(all, 'genres')
const moods = dictionary(picks, 'moods')
const themes = dictionary(picks, 'themes')
const byId = new Map(all.map((e) => [e.id, e]))
const basics = (rows) => ({
  step: rows.map((r, i) => r.id - (rows[i - 1]?.id ?? 0)), // from one id to the next
  title: column(rows, 'title'),
  type: rows.map(types.code),
  episodes: column(rows, 'episodes'),
  minutes: column(rows, 'minutes'),
  year: column(rows, 'year'),
  studio: rows.map(studios.code),
  score: column(rows, 'score'),
  poster: column(rows, 'poster'),
  average: idsWith(rows, 'average'),
  airing: idsWith(rows, 'airing'),
})

await writeFile(
  path.join(DATA, 'catalogue.json'),
  written({
    updated,
    total: all.length,
    types: types.all,
    studios: studios.all,
    allGenres: genres.all,
    allMoods: moods.all,
    allThemes: themes.all,
    ...basics(picks),
    genres: picks.map(genres.code),
    moods: picks.map(moods.code),
    intensity: column(picks, 'intensity'),
    dark: column(picks, 'dark'),
    level: picks.map((p) => LEVELS.indexOf(p.level)),
    themes: picks.map(themes.code),
    // Only for the shows of more than one season: how many there are, how many episodes that makes, and 1 if there's no end in sight.
    runs: Object.fromEntries(
      picks.filter((p) => p.run).map(({ id, run }) => {
        const episodes = run.ids.reduce((n, i) => n + (byId.get(i).episodes ?? 0), 0)
        return [id, [run.count, episodes, ...(run.open ? [1] : [])]]
      }),
    ),
    // The later seasons that have a description of their own: the show, and which season of it they are.
    later: Object.fromEntries(picks.filter((p) => place.has(p.id)).map(({ id }) => [id, [place.get(id).of, place.get(id).season]])),
    // The entries that are several of its seasons in one, and how many.
    holds,
  }),
)
/** The site puts the parts of a season in order by year and id. Where that isn't the order of seasons.txt, this says which comes when. */
const turns = {}
for (const { entries } of runs) {
  for (const parts of Map.groupBy(entries.slice(1), (e) => e.season).values()) {
    const sorted = parts.toSorted((a, b) => (byId.get(a.id).year ?? 0) - (byId.get(b.id).year ?? 0) || a.id - b.id)
    if (sorted.some((e, i) => e !== parts[i])) parts.forEach((e, i) => (turns[e.id] = i + 1))
  }
}
await writeFile(
  path.join(DATA, 'extras.json'),
  written({
    romaji: column(picks, 'romaji'),
    ...basics(extras),
    originals: column(extras, 'romaji'),
    of: column(extras, 'of'),
    season: extras.map((e) => e.season ?? 0),
    turns,
    genres: extras.map((e) => (e.season ? 0 : genres.code(e))), // a season has those of the show
    bare: extras.filter((e) => !e.pitch).map((e) => e.id),
  }),
)
await mkdir(path.join(DATA, 'pitches'), { recursive: true })
await Promise.all(
  Array.from({ length: FILES }, (_, n) => {
    const some = all.filter((e) => e.pitch && e.id % FILES === n)
    return writeFile(path.join(DATA, `pitches/${String(n).padStart(2, '0')}.json`), written(Object.fromEntries(some.map((e) => [e.id, e.pitch]))))
  }),
)
console.log(`All ${all.length} ids match. Wrote the catalogue as of ${updated}.`)
