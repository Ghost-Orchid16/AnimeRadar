import * as THREE from 'three'
import { NOISE, WIND } from './glsl'
import { groundHeight } from './terrain'
import { rng } from './noise'
import { BLOOMS, drawBloom } from '../scene/paint'
import { mulberry32 } from '../scene/random'

/*
  The meadow in front of the camera: instanced grass blades and flowers.
  Both read the same wind field, so a gust moves through them together.
*/

export type Shared = {
  uTime: { value: number }
  uWindDir: { value: THREE.Vector2 }
  uWind: { value: number }
  uSunColor: { value: THREE.Color }
  uAmbient: { value: THREE.Color }
  uFogColor: { value: THREE.Color }
  uFogDensity: { value: number }
  uRim: { value: number }
}

const TAU = Math.PI * 2

function bladeGeometry() {
  const segs = 4
  const pos: number[] = []
  for (let i = 0; i < segs; i++) {
    const t = i / segs
    const w = 0.036 * Math.pow(1 - t, 0.8) + 0.003
    const bend = t * t * 0.14
    pos.push(-w, t, bend, w, t, bend)
  }
  pos.push(0, 1, 0.14)
  const index: number[] = []
  for (let i = 0; i < segs - 1; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 3, a, a + 3, a + 2)
  }
  const last = (segs - 1) * 2
  index.push(last, last + 1, segs * 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  return g
}

export function buildGrass(count: number, shared: Shared) {
  const blade = bladeGeometry()
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = blade.index
  geo.setAttribute('position', blade.getAttribute('position'))
  const offsets = new Float32Array(count * 3)
  const params = new Float32Array(count * 4)
  const r = rng(7)
  let k = 0
  let guard = 0
  while (k < count && guard < count * 6) {
    guard++
    const z = -17 - Math.pow(r(), 1.25) * 48
    const spread = 30 + (-z - 17) * 1.15
    const x = (r() * 2 - 1) * spread
    const y = groundHeight(x, z)
    if (y < 0.35) continue
    const near = 1 - Math.min(1, (-z - 17) / 48)
    offsets[k * 3] = x
    offsets[k * 3 + 1] = y - 0.03
    offsets[k * 3 + 2] = z
    params[k * 4] = r() * TAU
    params[k * 4 + 1] = (0.24 + r() * 0.3) * (0.9 + near * 0.12)
    params[k * 4 + 2] = r()
    params[k * 4 + 3] = r()
    k++
  }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3))
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4))
  geo.instanceCount = k

  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uBase: { value: new THREE.Color('#24592a') },
      uTip: { value: new THREE.Color('#93cf55') },
      uTipAlt: { value: new THREE.Color('#cfe478') },
    },
    vertexShader: /* glsl */ `
      ${NOISE}
      ${WIND}
      attribute vec3 aOffset;
      attribute vec4 aParams;
      uniform float uFogDensity;
      varying float vT;
      varying float vTint;
      varying float vFog;
      void main() {
        float t = position.y;
        float hgt = aParams.y;
        vec3 p = vec3(position.x, t * hgt, position.z * hgt);
        float c = cos(aParams.x);
        float s = sin(aParams.x);
        p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
        vec3 world = aOffset + p;
        vec2 w = windAt(aOffset.xz) + (aParams.w - 0.5) * 0.25 * uWindDir;
        float k = t * t;
        world.xz += w * k * hgt;
        world.y -= dot(w, w) * k * hgt * 0.35;
        vec4 mv = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mv;
        vT = t;
        vTint = aParams.z;
        float d = length(mv.xyz);
        vFog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uBase;
      uniform vec3 uTip;
      uniform vec3 uTipAlt;
      uniform vec3 uSunColor;
      uniform vec3 uAmbient;
      uniform vec3 uFogColor;
      uniform float uRim;
      varying float vT;
      varying float vTint;
      varying float vFog;
      void main() {
        vec3 tip = mix(uTip, uTipAlt, vTint);
        vec3 c = mix(uBase, tip, smoothstep(0.0, 0.95, vT));
        // Ambient occlusion: little sky reaches the roots.
        float ao = mix(0.42, 1.0, smoothstep(0.0, 0.6, vT));
        c *= ao * (uAmbient + uSunColor * (0.3 + 0.7 * vT));
        // Low sun lights the tips from behind; at dusk they catch the sky.
        c += uSunColor * uRim * smoothstep(0.65, 1.0, vT) * 0.35;
        c += uFogColor * 0.07 * vT * vT;
        c = mix(c, uFogColor, vFog);
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  return mesh
}

function flowerAtlas() {
  const cell = 256
  const cv = document.createElement('canvas')
  cv.width = cell * 4
  cv.height = cell
  const ctx = cv.getContext('2d')!
  const picks = [0, 1, 2, 3]
  picks.forEach((b, i) => drawBloom(ctx, cell * i + cell / 2, cell / 2, cell * 0.4, BLOOMS[b], mulberry32(31 + i)))
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function buildFlowers(count: number, shared: Shared) {
  const quad = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = quad.index
  geo.setAttribute('position', quad.getAttribute('position'))
  geo.setAttribute('uv', quad.getAttribute('uv'))
  const offsets = new Float32Array(count * 3)
  const params = new Float32Array(count * 4)
  const r = rng(13)
  // Flowers grow in drifts.
  const drifts = Array.from({ length: 16 }, () => ({
    x: (r() * 2 - 1) * 40,
    z: -24 - r() * 30,
    spread: 3 + r() * 7,
    kind: Math.floor(r() * 4),
  }))
  let k = 0
  let guard = 0
  while (k < count && guard < count * 8) {
    guard++
    const d = drifts[Math.floor(r() * drifts.length)]
    const x = d.x + (r() + r() - 1) * d.spread
    const z = d.z + (r() + r() - 1) * d.spread * 0.6
    if (z > -20) continue
    const y = groundHeight(x, z)
    if (y < 0.5) continue
    const near = 1 - Math.min(1, (-z - 20) / 40)
    offsets[k * 3] = x
    offsets[k * 3 + 1] = y
    offsets[k * 3 + 2] = z
    params[k * 4] = (0.16 + r() * 0.13) * (0.8 + near * 0.9)
    params[k * 4 + 1] = r() < 0.8 ? d.kind : Math.floor(r() * 4)
    params[k * 4 + 2] = r()
    params[k * 4 + 3] = 0.22 + r() * 0.3
    k++
  }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3))
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4))
  geo.instanceCount = k

  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAtlas: { value: flowerAtlas() }, uGlow: { value: 0 } },
    vertexShader: /* glsl */ `
      ${NOISE}
      ${WIND}
      attribute vec3 aOffset;
      attribute vec4 aParams;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying float vFog;
      void main() {
        float size = aParams.x;
        float stem = aParams.w;
        vec3 center = aOffset + vec3(0.0, stem, 0.0);
        vec2 w = windAt(aOffset.xz);
        center.xz += w * stem;
        center.y -= dot(w, w) * stem * 0.3;
        vec4 mv = viewMatrix * vec4(center, 1.0);
        mv.xy += position.xy * size;
        gl_Position = projectionMatrix * mv;
        vUv = vec2((uv.x + aParams.y) / 4.0, uv.y);
        float d = length(mv.xyz);
        vFog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform vec3 uSunColor;
      uniform vec3 uAmbient;
      uniform vec3 uFogColor;
      uniform float uGlow;
      varying vec2 vUv;
      varying float vFog;
      void main() {
        vec4 t = texture2D(uAtlas, vUv);
        // Alpha masking: the petals' outline comes from the texture.
        if (t.a < 0.5) discard;
        vec3 c = t.rgb * (uAmbient * 0.95 + uSunColor * 0.7 + uGlow);
        c = mix(c, uFogColor, vFog);
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  return mesh
}
