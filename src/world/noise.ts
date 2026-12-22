/*
  Noise on the CPU side: the terrain's height and colours are worked out
  once, here, so grass and trees can be placed on the exact same ground.
*/

function hash2(ix: number, iz: number, seed: number) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Smooth value noise, 0..1. */
export function valueNoise(x: number, z: number, seed: number) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

/** Fractal value noise, 0..1. */
export function fbm2(x: number, z: number, seed: number, octaves = 5) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq, seed + i * 17)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

/** Ridged noise for mountain crests, 0..1. */
export function ridged(x: number, z: number, seed: number, octaves = 5) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  let prev = 1
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise(x * freq, z * freq, seed + i * 31) * 2 - 1)
    n *= n
    sum += n * amp * prev
    prev = n
    norm += amp
    amp *= 0.5
    freq *= 2.1
  }
  return sum / norm
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

export function smooth(a: number, b: number, x: number) {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Small seeded generator for placing things. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
  A tileable noise image, size x size, with normals in RGB. Used as the
  water's ripple normal map. Periodic in both directions so it wraps.
*/
export function tileableNormalMap(size: number, period: number, seed: number) {
  const height = new Float32Array(size * size)
  const per = (x: number, z: number, p: number, s: number) => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    const fx = x - ix
    const fz = z - iz
    const ux = fx * fx * (3 - 2 * fx)
    const uz = fz * fz * (3 - 2 * fz)
    const w = (i: number) => ((i % p) + p) % p
    const a = hash2(w(ix), w(iz), s)
    const b = hash2(w(ix + 1), w(iz), s)
    const c = hash2(w(ix), w(iz + 1), s)
    const d = hash2(w(ix + 1), w(iz + 1), s)
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0
      let amp = 0.5
      let p = period
      for (let o = 0; o < 4; o++) {
        v += amp * per((x / size) * p, (y / size) * p, p, seed + o * 13)
        amp *= 0.5
        p *= 2
      }
      height[y * size + x] = v
    }
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x - 1 + size) % size)]
      const r = height[y * size + ((x + 1) % size)]
      const u = height[((y - 1 + size) % size) * size + x]
      const d = height[((y + 1) % size) * size + x]
      let nx = (l - r) * 6
      let ny = (u - d) * 6
      let nz = 1
      const len = Math.hypot(nx, ny, nz)
      nx /= len
      ny /= len
      nz /= len
      const i = (y * size + x) * 4
      data[i] = Math.round((nx * 0.5 + 0.5) * 255)
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      data[i + 3] = 255
    }
  }
  return data
}

/** A slowly turning vector field, encoded in RG, for the water's flow map. */
export function flowField(size: number, seed: number) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = fbm2((x / size) * 3, (y / size) * 3, seed, 3) * Math.PI * 4
      const s = 0.35 + 0.65 * fbm2((x / size) * 2 + 9, (y / size) * 2, seed + 5, 3)
      const i = (y * size + x) * 4
      data[i] = Math.round((Math.cos(a) * s * 0.5 + 0.5) * 255)
      data[i + 1] = Math.round((Math.sin(a) * s * 0.5 + 0.5) * 255)
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  return data
}
