export type Rng = () => number

/** Small, fast, seeded generator so every paint of the scene is identical. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const between = (r: Rng, a: number, b: number) => a + (b - a) * r()

export function pick<T>(r: Rng, items: readonly T[]): T {
  return items[Math.floor(r() * items.length)]
}

/** Smooth 1D value noise in 0..1. */
export function noise1D(seed: number) {
  const r = mulberry32(seed)
  const size = 1024
  const values = Array.from({ length: size }, () => r())
  return (x: number) => {
    const i = Math.floor(x)
    const f = x - i
    const a = values[((i % size) + size) % size]
    const b = values[(((i + 1) % size) + size) % size]
    const u = f * f * (3 - 2 * f)
    return a + (b - a) * u
  }
}

/** Fractal sum of octaves, normalised to 0..1. */
export function fbm(noise: (x: number) => number, x: number, octaves = 5) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}
