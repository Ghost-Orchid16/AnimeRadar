/*
  Builds src/data/catalogue.json from the hand-written list in catalogue/picks.txt.

    npm run enrich                    facts from MyAnimeList through the Jikan API
    npm run enrich -- --offline       facts from the anime-offline-database instead
    npm run enrich -- --offline db.json   the same, from a copy you already downloaded

  Every id is checked: if the title behind it isn't the show named in picks.txt,
  the script lists the mismatches and writes nothing.

  Jikan allows 60 requests a minute, so a full run takes about four minutes.
  If Jikan can't be reached at all, the script switches to the offline database.
*/
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PICKS = path.join(ROOT, 'catalogue/picks.txt')
const CORRECTIONS = path.join(ROOT, 'catalogue/corrections.json')
const OUT = path.join(ROOT, 'src/data/catalogue.json')
const CACHE = path.join(ROOT, 'node_modules/.cache/animeradar')
const JIKAN = 'https://api.jikan.moe/v4'
const OFFLINE_DB =
  'https://github.com/manami-project/anime-offline-database/releases/latest/download/anime-offline-database-minified.json'

const MOODS = ['hype', 'cozy', 'emotional', 'dark', 'funny', 'mind-bending', 'romantic', 'epic', 'chill']
const LEVELS = ['new', 'some', 'deep']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

// ---------- source one: Jikan

async function jikan(id) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${JIKAN}/anime/${id}`, { signal: AbortSignal.timeout(20_000) })
    if (res.ok) return (await res.json()).data
    if (res.status === 404) return null
    if (attempt >= 5) throw new Error(`Jikan answered ${res.status} for id ${id}`)
    await sleep(2000 * 2 ** attempt) // too many requests, or MyAnimeList is slow: wait and ask again
  }
}

const minutesFrom = (text = '') => {
  const h = /(\d+)\s*hr/.exec(text)
  const m = /(\d+)\s*min/.exec(text)
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) || null
}

async function fromJikan(picks) {
  const found = new Map()
  for (const [i, pick] of picks.entries()) {
    const started = Date.now()
    const a = await jikan(pick.id)
    if (a) {
      found.set(pick.id, {
        names: a.titles.map((t) => t.title),
        poster: a.images.webp?.large_image_url ?? a.images.jpg.large_image_url,
        type: a.type,
        episodes: a.episodes ?? null,
        minutes: minutesFrom(a.duration),
        year: a.year ?? a.aired?.prop?.from?.year ?? null,
        studio: a.studios[0]?.name ?? null,
        genres: a.genres.map((g) => g.name),
        score: a.score ?? null,
        popularity: a.popularity ?? null,
      })
    }
    process.stdout.write(`\r  ${i + 1} of ${picks.length}  ${pick.title.slice(0, 40).padEnd(40)}`)
    await sleep(Math.max(0, 1050 - (Date.now() - started))) // stays under 60 a minute
  }
  process.stdout.write('\n')
  return found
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

async function fromOfflineDatabase(picks, file) {
  let source = file
  if (!source) {
    source = path.join(CACHE, 'anime-offline-database.json')
    if (!existsSync(source)) {
      console.log('  downloading the database (about 60 MB)')
      const res = await fetch(OFFLINE_DB)
      if (!res.ok) throw new Error(`The database download answered ${res.status}`)
      await mkdir(CACHE, { recursive: true })
      await writeFile(source, Buffer.from(await res.arrayBuffer()))
    }
  }
  const db = JSON.parse(await readFile(source, 'utf8'))
  const wanted = new Set(picks.map((p) => `https://myanimelist.net/anime/${p.id}`))
  const found = new Map()
  for (const a of db.data) {
    const link = a.sources.find((s) => wanted.has(s))
    if (!link) continue
    found.set(Number(link.split('/').pop()), {
      names: [a.title, ...a.synonyms],
      poster: a.picture,
      type: a.type === 'MOVIE' ? 'Movie' : a.type,
      episodes: a.episodes || null,
      minutes: a.duration ? Math.round(a.duration.value / 60) : null,
      year: a.animeSeason.year ?? null,
      studio: studioName(a.studios[0]),
      genres: null, // its tags mix several sites, so the hand-written genres stay
      score: a.score ? Math.round(a.score.arithmeticMean * 10) / 10 : null,
      popularity: null,
    })
  }
  return { found, updated: db.lastUpdate }
}

// ---------- put it together

const args = process.argv.slice(2)
const offline = args.includes('--offline')
const file = args.find((a) => !a.startsWith('--'))

const picks = parsePicks(await readFile(PICKS, 'utf8'))
const corrections = JSON.parse(await readFile(CORRECTIONS, 'utf8'))
console.log(`${picks.length} shows in the list`)

let source = 'jikan'
let updated = new Date().toISOString().slice(0, 10)
let found
if (!offline) {
  try {
    await fetch(`${JIKAN}/anime/1`, { signal: AbortSignal.timeout(15_000) })
    console.log('Asking Jikan about each one:')
    found = await fromJikan(picks)
  } catch (err) {
    console.warn(`\nJikan can't be reached (${err.cause?.code ?? err.message}). Using the offline database instead.`)
  }
}
if (!found) {
  source = 'anime-offline-database'
  const db = await fromOfflineDatabase(picks, file)
  found = db.found
  updated = db.updated
}

const wrong = []
const shows = picks.map((pick) => {
  const facts = found.get(pick.id)
  if (!facts) {
    wrong.push(`${pick.id}: no such id (wanted "${pick.title}")`)
    return null
  }
  if (!titleMatches(pick.title, facts.names)) wrong.push(`${pick.id}: is "${facts.names[0]}", not "${pick.title}"`)
  const { names, genres, ...rest } = facts
  // The Japanese title helps people who search for "Shingeki no Kyojin".
  const romaji = plain(names[0]) === plain(pick.title) ? undefined : names[0]
  const known = (g) => genres?.includes(g)
  return {
    ...pick,
    // MyAnimeList's own genres first, then the extra ones picked by hand (Music, Historical).
    genres: genres ? [...new Set([...pick.genres.filter(known), ...pick.genres.filter((g) => !known(g)), ...genres])] : pick.genres,
    ...rest,
    romaji,
    ...corrections[pick.id],
  }
})
if (wrong.length) {
  console.error(`\nThese ids don't match, so nothing was written:\n  ${wrong.join('\n  ')}`)
  process.exit(1)
}

const body = shows.map((s) => `    ${JSON.stringify(s)}`).join(',\n')
await writeFile(OUT, `{\n  "source": ${JSON.stringify(source)},\n  "updated": ${JSON.stringify(updated)},\n  "shows": [\n${body}\n  ]\n}\n`)
console.log(`All ${shows.length} ids match. Wrote ${path.relative(ROOT, OUT)} (${source}, ${updated}).`)
