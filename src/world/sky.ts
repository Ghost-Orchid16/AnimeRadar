import * as THREE from 'three'
import { NOISE } from './glsl'
import { DAY_LIGHT, SUNSET_LIGHT, paintCloud, type CloudLight, type CloudSpec, type Tower } from '../scene/paint'

/*
  The sky dome is painted entirely in its shader: gradient, sun, a halo,
  high cirrus from noise, and stars at dusk. The big clouds are the same
  hand-tuned cumulus painter as before, drawn into textures and hung far
  away as alpha-masked billboards.
*/

export function buildSky() {
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
    uSunColor: { value: new THREE.Color() },
    uGlow: { value: 0.6 },
    uSunVisible: { value: 1 },
    uCirrus: { value: new THREE.Color('#ffffff') },
    uCirrusAmt: { value: 0.3 },
    uStars: { value: 0 },
    uTime: { value: 0 },
    uOcclusion: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uCirrus;
      uniform float uGlow;
      uniform float uSunVisible;
      uniform float uCirrusAmt;
      uniform float uStars;
      uniform float uTime;
      uniform float uOcclusion;
      varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float sd = max(dot(d, uSunDir), 0.0);
        float disc = smoothstep(0.99935, 0.99968, sd) * uSunVisible;
        if (uOcclusion > 0.5) {
          // Only the sun is a light source for the beams pass.
          gl_FragColor = vec4(uSunColor * (disc * 3.0 + pow(sd, 260.0) * 0.9 * uSunVisible), 1.0);
          return;
        }
        vec3 sky = mix(uMid, uZenith, smoothstep(0.02, 0.62, h));
        sky = mix(uHorizon, sky, smoothstep(-0.04, 0.22, h));
        sky += uSunColor * (pow(sd, 8.0) * 0.22 + pow(sd, 64.0) * 0.55) * uGlow;

        // High cirrus, stretched along the wind.
        vec2 cp = d.xz / max(h + 0.12, 0.08);
        float ci = fbm2(cp * vec2(0.8, 2.6) + vec2(uTime * 0.004, 0.0));
        float cir = smoothstep(0.12, 0.7, ci) * smoothstep(0.06, 0.4, h) * uCirrusAmt;
        sky = mix(sky, uCirrus, cir * 0.5);

        // Stars, as small round points, at dusk.
        if (uStars > 0.001) {
          vec2 suv = vec2(atan(d.z, d.x), asin(clamp(h, -1.0, 1.0))) * 80.0;
          vec2 cell = floor(suv);
          vec2 f = fract(suv) - 0.5 - (vec2(hash12(cell + 1.3), hash12(cell + 2.1)) - 0.5) * 0.5;
          float r = hash12(cell);
          float star = step(0.962, r) * smoothstep(0.16, 0.0, length(f));
          float twinkle = 0.6 + 0.4 * sin(uTime * 2.0 + r * 40.0);
          sky += vec3(1.0, 0.95, 0.88) * star * twinkle * uStars * smoothstep(0.08, 0.35, h) * 1.8;
        }
        sky += uSunColor * disc * 2.6;
        gl_FragColor = vec4(sky, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), material)
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

const bank = (): Tower[] =>
  [0.06, 0.17, 0.3, 0.42, 0.55, 0.67, 0.79, 0.91].map((t, i) => ({
    t,
    h: [0.6, 0.95, 0.5, 0.8, 0.65, 1, 0.55, 0.75][i],
    s: 0.045,
  }))

type CloudDef = {
  size: [number, number]
  spec: CloudSpec
  at: { x: number; y: number; z: number; w: number }
}

const CLOUDS: CloudDef[] = [
  {
    size: [2400, 260],
    spec: { x: 1200, base: 250, w: 2360, h: 190, towers: bank(), seed: 3 },
    at: { x: 0, y: -6, z: -1380, w: 3400 },
  },
  {
    size: [1600, 1100],
    spec: {
      x: 800, base: 1080, w: 1320, h: 1000, seed: 11,
      towers: [
        { t: 0.22, h: 0.42, s: 0.11 }, { t: 0.46, h: 1, s: 0.12 }, { t: 0.66, h: 0.74, s: 0.1 }, { t: 0.86, h: 0.36, s: 0.08 },
      ],
    },
    at: { x: 430, y: 4, z: -1500, w: 1150 },
  },
  {
    size: [1200, 560],
    spec: { x: 600, base: 550, w: 1120, h: 420, seed: 23, towers: [{ t: 0.3, h: 0.85, s: 0.15 }, { t: 0.64, h: 1, s: 0.14 }] },
    at: { x: -620, y: 0, z: -1450, w: 760 },
  },
]

function paintTexture(def: CloudDef, light: CloudLight) {
  const cv = document.createElement('canvas')
  cv.width = def.size[0]
  cv.height = def.size[1]
  paintCloud(cv.getContext('2d')!, def.spec, light)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.premultiplyAlpha = true
  tex.anisotropy = 4
  return tex
}

export function buildClouds(shared: { uTime: { value: number }; uOcclusion: { value: number } }) {
  const group = new THREE.Group()
  const cloudUniforms = {
    uMix: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
  }
  for (const def of CLOUDS) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uDay: { value: paintTexture(def, DAY_LIGHT) },
        uSunset: { value: paintTexture(def, SUNSET_LIGHT) },
        uMix: cloudUniforms.uMix,
        uTint: cloudUniforms.uTint,
        uTime: shared.uTime,
        uOcclusion: shared.uOcclusion,
      },
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDay;
        uniform sampler2D uSunset;
        uniform float uMix;
        uniform float uTime;
        uniform float uOcclusion;
        uniform vec3 uTint;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          // Displacement: the outline billows very slowly, the way a cloud does.
          vec2 q = vUv * vec2(7.0, 5.0);
          vec2 uv = vUv + vec2(snoise(q + uTime * 0.03), snoise(q + 9.1 - uTime * 0.025)) * 0.0045;
          vec4 c = mix(texture2D(uDay, uv), texture2D(uSunset, uv), uMix);
          if (uOcclusion > 0.5) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, c.a);
            return;
          }
          gl_FragColor = vec4(c.rgb * uTint, c.a);
        }`,
    })
    const h = (def.at.w * def.size[1]) / def.size[0]
    const geo = new THREE.PlaneGeometry(def.at.w, h)
    geo.translate(0, h / 2, 0)
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(def.at.x, def.at.y, def.at.z)
    mesh.lookAt(0, def.at.y, 0)
    group.add(mesh)
  }
  return { group, uniforms: cloudUniforms }
}
