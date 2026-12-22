import * as THREE from 'three'

/*
  Screen-space passes. Volumetric light ("god rays"): the sun is drawn
  alone against black occluders, then smeared outward from its position
  on screen, so light streams around the clouds and over the hills.
*/

const quadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

export const RaysBlurShader = {
  uniforms: {
    tInput: { value: null as THREE.Texture | null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uDensity: { value: 1 },
    uDecay: { value: 0.965 },
  },
  vertexShader: quadVertex,
  fragmentShader: /* glsl */ `
    uniform sampler2D tInput;
    uniform vec2 uSun;
    uniform float uDensity;
    uniform float uDecay;
    varying vec2 vUv;
    void main() {
      vec2 delta = (vUv - uSun) * uDensity / 40.0;
      vec2 uv = vUv;
      vec3 acc = vec3(0.0);
      float weight = 1.0;
      for (int i = 0; i < 40; i++) {
        acc += texture2D(tInput, uv).rgb * weight;
        weight *= uDecay;
        uv -= delta;
      }
      // Normalised by the sum of the weights (about 21.7 for 40 samples).
      gl_FragColor = vec4(acc / 21.7, 1.0);
    }`,
}

export const RaysCombineShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tRays: { value: null as THREE.Texture | null },
    uStrength: { value: 0.5 },
  },
  vertexShader: quadVertex,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tRays;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c += texture2D(tRays, vUv).rgb * uStrength;
      gl_FragColor = vec4(c, 1.0);
    }`,
}

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uLift: { value: new THREE.Vector3(0, 0, 0) },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.18 },
  },
  vertexShader: quadVertex,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uGain;
    uniform vec3 uLift;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = c * uGain + uLift;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.3, 0.85, length(q * vec2(1.0, 0.8)));
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
}
