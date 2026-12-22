import * as THREE from 'three'
import { groundHeight } from './terrain'
import { rng } from './noise'

/*
  Two particle systems, both emissive so bloom gives them their glow:
  fireflies that come out over the meadow and the lake at dusk, and warm
  motes of pollen drifting through the golden-hour light.
*/

type Field = { count: number; seed: number; x: [number, number]; z: [number, number]; y: [number, number]; aboveGround: boolean }

function points(f: Field) {
  const r = rng(f.seed)
  const pos = new Float32Array(f.count * 3)
  const seeds = new Float32Array(f.count * 4)
  for (let i = 0; i < f.count; i++) {
    const x = f.x[0] + r() * (f.x[1] - f.x[0])
    const z = f.z[0] + r() * (f.z[1] - f.z[0])
    const base = f.aboveGround ? Math.max(groundHeight(x, z), 0) : 0
    pos[i * 3] = x
    pos[i * 3 + 1] = base + f.y[0] + r() * (f.y[1] - f.y[0])
    pos[i * 3 + 2] = z
    seeds.set([r(), r(), r(), r()], i * 4)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  return g
}

function material(uTime: { value: number }, colour: string, size: number, drift: number, blink: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color(colour) },
      uAlpha: { value: 0 },
      uSize: { value: size },
      uPixelRatio: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uSize;
      uniform float uPixelRatio;
      varying float vBlink;
      void main() {
        vec3 p = position;
        float t = uTime * 0.55 + aSeed.x * 6.2831;
        p.x += sin(t * 0.7 + aSeed.y * 4.0) * ${drift.toFixed(2)};
        p.y += sin(t * 1.1 + aSeed.z * 5.0) * ${(drift * 0.45).toFixed(2)};
        p.z += cos(t * 0.5 + aSeed.w * 3.0) * ${drift.toFixed(2)};
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uSize * uPixelRatio * (30.0 / max(-mv.z, 1.0)), 14.0 * uPixelRatio);
        float b = 0.5 + 0.5 * sin(uTime * 2.1 + aSeed.x * 30.0);
        vBlink = mix(1.0, 0.25 + 0.75 * b * b * b, ${blink.toFixed(2)});
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying float vBlink;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        a *= a;
        gl_FragColor = vec4(uColor * a * vBlink * uAlpha, 1.0);
      }`,
  })
}

export function buildFireflies(count: number, uTime: { value: number }) {
  const geo = points({ count, seed: 51, x: [-45, 45], z: [-24, -96], y: [0.4, 2.4], aboveGround: true })
  const m = new THREE.Points(geo, material(uTime, '#ffe58a', 5.5, 0.9, 1))
  m.frustumCulled = false
  return m
}

export function buildMotes(count: number, uTime: { value: number }) {
  const geo = points({ count, seed: 77, x: [-30, 140], z: [-30, -200], y: [1, 28], aboveGround: true })
  const m = new THREE.Points(geo, material(uTime, '#ffd9a3', 2.4, 2.2, 0.4))
  m.frustumCulled = false
  return m
}
