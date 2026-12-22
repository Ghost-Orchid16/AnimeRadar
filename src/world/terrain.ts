import * as THREE from 'three'
import { NOISE } from './glsl'
import { clamp01, fbm2, ridged, smooth } from './noise'

/*
  The ground: a meadow near the camera, a lake in the middle distance,
  hills behind it and two mountain ranges on the horizon. Heights come
  from noise (displacement); colours, ambient occlusion and the drifting
  shadows of clouds are worked out per vertex and per pixel.
*/

export const WATER_Y = 0
export const LAKE = { x: 6, z: -74, rx: 36, rz: 21 }

export function groundHeight(x: number, z: number) {
  const ahead = -z
  const hillsRaw = (fbm2(x * 0.0042 + 3.1, z * 0.0042 - 1.7, 11) - 0.42) * 80
  const hills = Math.max(hillsRaw, -5) * smooth(60, 260, ahead)
  const swell = (fbm2(x * 0.02, z * 0.02, 23) - 0.5) * 3
  const rise = 2.4 * Math.exp(-((x * x) / 1100 + ((z + 28) * (z + 28)) / 520))
  const lx = (x - LAKE.x) / LAKE.rx
  const lz = (z - LAKE.z) / LAKE.rz
  const basin = -6.5 * Math.exp(-(lx * lx + lz * lz) * 1.15)
  return 1.4 + hills + swell + rise + basin
}

export type TreeSpot = { x: number; z: number; r: number }

const col = (hex: string) => new THREE.Color(hex)

export function buildTerrain(trees: TreeSpot[]) {
  const W = 1400
  const D = 900
  const SX = 280
  const SZ = 180
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ)
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, 0, -380)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const n = pos.count
  const heights = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const h = groundHeight(pos.getX(i), pos.getZ(i))
    heights[i] = h
    pos.setY(i, h)
  }
  geo.computeVertexNormals()
  const normals = geo.attributes.normal as THREE.BufferAttribute

  const nx = SX + 1
  const nz = SZ + 1
  const dx = W / SX
  const dz = D / SZ
  const grassA = col('#76bd4c')
  const grassB = col('#afd963')
  const slopeGreen = col('#4c9645')
  const shore = col('#c2b682')
  const mud = col('#64714a')
  const colors = new Float32Array(n * 3)
  const c = new THREE.Color()
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = heights[i]
      // Ambient occlusion: hollows and the ground under trees get less sky.
      const hl = heights[iz * nx + Math.max(0, ix - 1)]
      const hr = heights[iz * nx + Math.min(nx - 1, ix + 1)]
      const hu = heights[Math.max(0, iz - 1) * nx + ix]
      const hd = heights[Math.min(nz - 1, iz + 1) * nx + ix]
      const lap = (hl + hr - 2 * h) / (dx * dx) + (hu + hd - 2 * h) / (dz * dz)
      let ao = 1 - clamp01(lap * 6) * 0.35
      for (const t of trees) {
        const d2 = (x - t.x) * (x - t.x) + (z - t.z) * (z - t.z)
        ao *= 1 - 0.5 * Math.exp(-d2 / (t.r * t.r * 2.2))
      }
      c.copy(grassA).lerp(grassB, fbm2(x * 0.03, z * 0.03, 41))
      c.lerp(slopeGreen, clamp01((1 - normals.getY(i)) * 2.5))
      c.lerp(shore, (1 - smooth(0.05, 0.55, h)) * 0.8)
      if (h < 0) c.lerp(mud, clamp01(-h / 2))
      c.multiplyScalar(ao)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const uniforms = {
    uTime: { value: 0 },
    uCloudShadow: { value: 1 },
    uSpeckle: { value: 1 },
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform float uCloudShadow;
        uniform float uSpeckle;
        ${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Procedural texture: broad patches and, close up, finer grain.
        float dist = length(vWorldPos - cameraPosition);
        float broad = snoise(vWorldPos.xz * 0.07);
        float fine = snoise(vWorldPos.xz * 0.9) * (1.0 - smoothstep(20.0, 80.0, dist));
        diffuseColor.rgb *= 0.93 + 0.07 * broad + 0.06 * fine;
        // Flowers too far away to model: dots of colour on the slopes.
        vec2 cell = floor(vWorldPos.xz * 0.7);
        vec2 f = fract(vWorldPos.xz * 0.7) - 0.5;
        float dotMask = step(length(f), 0.3) * step(0.93, hash12(cell));
        float speck = dotMask * smoothstep(18.0, 45.0, dist) * (1.0 - smoothstep(260.0, 520.0, dist));
        speck *= uSpeckle * step(0.4, vWorldPos.y);
        vec3 speckCol = mix(vec3(1.0, 0.42, 0.52), vec3(1.0, 0.92, 0.95), hash12(cell + 3.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, speckCol, speck);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Soft shadows of clouds drifting over the land.
        float cs = smoothstep(0.1, 0.6, snoise(vWorldPos.xz * 0.004 + uTime * vec2(0.0045, 0.0018)));
        outgoingLight *= mix(1.0, 0.68, cs * uCloudShadow);
        #include <opaque_fragment>`,
      )
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  return { mesh, uniforms }
}

/** Two ranges on the horizon, lifted from ridged noise. Fog does the distance. */
export function buildMountains() {
  const group = new THREE.Group()
  const ranges = [
    { w: 4400, d: 820, z: -1320, height: 240, seed: 7, freq: 0.0016, low: '#6b9ad1', high: '#a9c8eb' },
    { w: 3400, d: 440, z: -790, height: 125, seed: 19, freq: 0.0025, low: '#3d7aa6', high: '#6aa4d0' },
  ]
  for (const r of ranges) {
    const geo = new THREE.PlaneGeometry(r.w, r.d, 240, 56)
    geo.rotateX(-Math.PI / 2)
    geo.translate(0, -2, r.z)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const near = r.z + r.d / 2
    const low = col(r.low)
    const high = col(r.high)
    const colors = new Float32Array(pos.count * 3)
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const t = (near - z) / r.d
      const env = smooth(0, 0.45, t) * (1 - 0.3 * smooth(0.7, 1, t))
      const crest = Math.pow(ridged(x * r.freq + r.seed, z * r.freq, r.seed), 1.6)
      const body = fbm2(x * 0.004, z * 0.004, r.seed + 3)
      const h = (crest * r.height + body * r.height * 0.28) * env - 2
      pos.setY(i, h)
      c.copy(low).lerp(high, clamp01(h / r.height))
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    geo.computeVertexNormals()
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
    group.add(mesh)
  }
  return group
}
