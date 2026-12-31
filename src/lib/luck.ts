/*
  Chance, with a memory. What this browser was shown lately waits until everything else
  has had its turn, so that nobody meets the same anime every time the site is opened.
*/

const KEY = 'animeradar.shown'
const KEEP = 120

export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** What was shown lately, the latest last. */
let shown: number[] = []
try {
  const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
  if (Array.isArray(kept)) shown = kept.filter(Number.isInteger)
} catch {
  // Private mode, or something else wrote nonsense there.
}
export const wasShown = (id: number) => shown.includes(id)

export function remember(ids: number[]) {
  shown = [...shown.filter((id) => !ids.includes(id)), ...ids].slice(-KEEP)
  try {
    localStorage.setItem(KEY, JSON.stringify(shown))
  } catch {
    // Then it only remembers until the tab closes.
  }
}

/** Some of them at random: first any that weren't shown lately, then those for which it is longest ago. */
export function draw<T extends { id: number }>(from: readonly T[], count: number): T[] {
  const ago = new Map(shown.map((id, i) => [id, i]))
  const drawn = shuffle(from)
    .sort((a, b) => (ago.get(a.id) ?? -1) - (ago.get(b.id) ?? -1))
    .slice(0, count)
  remember(drawn.map((s) => s.id))
  return drawn
}
