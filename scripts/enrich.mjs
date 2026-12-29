/*
  Builds src/data/catalogue.json and src/data/pitches.json from the hand-written list in catalogue/picks.txt.

    npm run enrich                                             downloads what it needs
    npm run enrich -- --facts FILE.csv --posters FILE.json     uses copies you already have

  Two public collections know the rest. Every show is looked up in both by its MyAnimeList id:
  - https://github.com/LeoRigasaki/Anime-dataset, a daily copy of MyAnimeList's own numbers:
    episodes, year, studio and score;
  - https://github.com/manami-project/anime-offline-database: posters and other titles, and the
    numbers of the few shows the first one doesn't have.

  Every id is checked: if the title behind it isn't the show named in picks.txt,
  the script lists the mismatches and writes nothing.
*/
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PICKS = path.join(ROOT, 'catalogue/picks.txt')
const CORRECTIONS = path.join(ROOT, 'catalogue/corrections.json')
const CATALOGUE = path.join(ROOT, 'src/data/catalogue.json')
const PITCHES = path.join(ROOT, 'src/data/pitches.json')
const CACHE = path.join(ROOT, 'node_modules/.cache/animeradar')
const FACTS = 'https://raw.githubusercontent.com/LeoRigasaki/Anime-dataset/main/data/raw/anime_seasonal_'
const POSTERS =
  'https://github.com/manami-project/anime-offline-database/releases/latest/download/anime-offline-database-minified.json'

const MOODS = ['hype', 'cozy', 'emotional', 'dark', 'funny', 'mind-bending', 'romantic', 'epic', 'chill']
const LEVELS = ['new', 'some', 'deep']

// ---------- the hand-written list

/** Straight quotes in the text file, proper ones on the site. */
const typeset = (s) =>
  s.replace(/(^|[\s(])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(“])'/g, '$1‘').replace(/'/g, '’')

function parsePicks(text) {
  const problems = []
  const seen = new Set()
  const picks = []
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    const cells = line.split(' | ').map((c) => c.trim())
    const at = `picks.txt line ${i + 1}`
    if (cells.length !== 9) return problems.push(`${at}: expected 9 fields, found ${cells.length}`)
    const [id, title, genres, moods, intensity, dark, level, themes, pitch] = cells
    const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean)
    const pick = {
      id: Number(id),
      title,
      genres: list(genres),
      moods: list(moods),
      intensity: Number(intensity),
      dark: Number(dark),
      level,
      themes: list(themes),
      pitch: typeset(pitch),
    }
    if (!Number.isInteger(pick.id) || pick.id < 1) problems.push(`${at}: "${id}" is not a MyAnimeList id`)
    if (seen.has(pick.id)) problems.push(`${at}: id ${id} is listed twice`)
    seen.add(pick.id)
    for (const m of pick.moods) if (!MOODS.includes(m)) problems.push(`${at}: unknown mood "${m}"`)
    if (!(pick.intensity >= 1 && pick.intensity <= 5)) problems.push(`${at}: intensity must be 1 to 5`)
    if (!(pick.dark >= 1 && pick.dark <= 3)) problems.push(`${at}: darkness must be 1 to 3`)
    if (!LEVELS.includes(level)) problems.push(`${at}: level must be one of ${LEVELS.join(', ')}`)
    picks.push(pick)
  })
  if (problems.length) throw new Error(`Please fix these first:\n  ${problems.join('\n  ')}`)
  return picks
}

// ---------- does the id really belong to that title?

const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')

function titleMatches(wanted, names) {
  const w = plain(wanted)
  return names.some((n) => {
    const p = plain(n)
    return p === w || (w.length > 6 && p.length > 6 && (p.startsWith(w) || w.startsWith(p)))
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

// ---------- put it together

const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)

const picks = parsePicks(await readFile(PICKS, 'utf8'))
const corrections = JSON.parse(await readFile(CORRECTIONS, 'utf8'))
console.log(`${picks.length} shows in the list`)

const offline = await fromOfflineDatabase(new Set(picks.map((p) => p.id)), option('--posters'))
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

const wrong = []
const shows = picks.map((pick) => {
  const spare = offline.found.get(pick.id)
  const own = facts.get(pick.id)
  if (!spare) {
    wrong.push(`${pick.id}: no such id (wanted "${pick.title}")`)
    return null
  }
  const names = [...(own?.names ?? []), ...spare.names]
  if (!titleMatches(pick.title, names)) wrong.push(`${pick.id}: is "${names[0]}", not "${pick.title}"`)
  const show = {
    ...pick,
    ...(own ?? spare),
    poster: spare.poster,
    episodes: own?.episodes ?? spare.episodes, // a show still on air has as many as were counted last
    // The Japanese title helps people who search for "Shingeki no Kyojin".
    romaji: plain(names[0]) === plain(pick.title) ? undefined : names[0],
    ...corrections[pick.id],
  }
  delete show.names
  delete show.pitch // these have a file of their own
  return show
})
if (wrong.length) {
  console.error(`\nThese ids don't match, so nothing was written:\n  ${wrong.join('\n  ')}`)
  process.exit(1)
}

const lines = (rows) => rows.map((r) => `    ${r}`).join(',\n')
await writeFile(
  CATALOGUE,
  `{\n  "updated": ${JSON.stringify(updated)},\n  "shows": [\n${lines(shows.map((s) => JSON.stringify(s)))}\n  ]\n}\n`,
)
await writeFile(PITCHES, `{\n${lines(picks.map((p) => `"${p.id}": ${JSON.stringify(p.pitch)}`))}\n}\n`)
console.log(`All ${shows.length} ids match. Wrote the catalogue as of ${updated}.`)
