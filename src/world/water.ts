import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { flowField, tileableNormalMap } from './noise'
import { LAKE, WATER_Y } from './terrain'

/*
  The lake. A planar reflection of the scene (sky, clouds, mountains,
  hills), broken up by ripples from a procedural normal map. A flow map
  carries those ripples along a slow current, in two phases blended so
  the pattern never smears.
*/

const LakeShader = {
  name: 'LakeShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uNormalMap: { value: null },
    uFlowMap: { value: null },
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color('#2f6f9a') },
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1) },
    uSunColor: { value: new THREE.Color('#ffffff') },
    uSunVisible: { value: 1 },
    uGlint: { value: 1 },
    uFogColor: { value: new THREE.Color('#ffffff') },
    uFogDensity: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vMap;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vMap = uv;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D uNormalMap;
    uniform sampler2D uFlowMap;
    uniform float uTime;
    uniform vec3 uDeep;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uSunVisible;
    uniform float uGlint;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vMap;
    void main() {
      // Flow map: two phases of the same ripples, each slid along the current.
      vec2 flow = (texture2D(uFlowMap, vMap).rg * 2.0 - 1.0) * 0.6 + vec2(0.25, 0.1);
      float t = uTime * 0.08;
      float p0 = fract(t);
      float p1 = fract(t + 0.5);
      float w = abs(1.0 - 2.0 * p0);
      vec2 base = vWorld.xz * 0.045;
      vec3 n0 = texture2D(uNormalMap, base - flow * p0).xyz * 2.0 - 1.0;
      vec3 n1 = texture2D(uNormalMap, base - flow * p1 + 0.5).xyz * 2.0 - 1.0;
      vec3 n = mix(n1, n0, w);
      vec3 fine = texture2D(uNormalMap, vWorld.xz * 0.17 + vec2(t * 0.7, -t * 0.4)).xyz * 2.0 - 1.0;
      n = normalize(n + fine * 0.5);

      // Planar reflection, displaced by the ripples.
      vec4 uv = vUv;
      uv.xy += n.xy * 0.022 * uv.w;
      // Kept just under the bloom threshold: only the sparkles below should glow.
      vec3 refl = min(texture2DProj(tDiffuse, uv).rgb, vec3(0.94));

      vec3 V = normalize(cameraPosition - vWorld);
      float fres = 0.3 + 0.7 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
      vec3 col = mix(uDeep, refl, fres);

      // Glints where the sun catches the ripples: bright enough to bloom.
      // The ripples tilt the surface enough that the highlight breaks into sparkles.
      vec3 N = normalize(vec3(n.x * 0.75, 1.0, n.y * 0.75));
      vec3 H = normalize(uSunDir + V);
      col += uSunColor * pow(max(dot(N, H), 0.0), 2400.0) * 1.6 * uGlint * uSunVisible;

      float d = length(cameraPosition - vWorld);
      col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * d * d));
      gl_FragColor = vec4(col, 1.0);
    }`,
}

function dataTexture(data: Uint8Array, size: number, repeat: boolean) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export function buildWater(reflectionSize: number) {
  const water = new Reflector(new THREE.PlaneGeometry(150, 90), {
    textureWidth: reflectionSize,
    textureHeight: reflectionSize,
    clipBias: 0.003,
    shader: LakeShader,
    multisample: 0,
  })
  water.rotation.x = -Math.PI / 2
  water.position.set(LAKE.x, WATER_Y, LAKE.z)
  const uniforms = (water.material as THREE.ShaderMaterial).uniforms
  uniforms.uNormalMap.value = dataTexture(tileableNormalMap(256, 8, 5), 256, true)
  uniforms.uFlowMap.value = dataTexture(flowField(128, 9), 128, false)
  return { water, uniforms }
}
