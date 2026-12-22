/*
  Shared GLSL. The simplex noise is from Ashima Arts / Stefan Gustavson's
  webgl-noise (MIT licence); the hash is Dave Hoskins' "Hash without Sine".
*/

export const NOISE = /* glsl */ `
vec3 an_mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 an_mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 an_permute(vec3 x) { return an_mod289(((x * 34.0) + 10.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = an_mod289(i);
  vec3 p = an_permute(an_permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float fbm2(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * snoise(p);
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`

/*
  The wind, as a flow field: a broad gust pattern travelling across the
  meadow, with finer flutter riding on it. Grass and flowers both read it,
  so they bend together.
*/
export const WIND = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWind;

vec2 windAt(vec2 xz) {
  float gust = snoise(xz * 0.025 - uWindDir * uTime * 0.18) * 0.5 + 0.5;
  float flutter = snoise(xz * 0.22 + vec2(uTime * 0.9, uTime * 0.35));
  float bend = uWind * (0.25 + 0.75 * gust * gust) + flutter * 0.08 * uWind;
  vec2 side = vec2(-uWindDir.y, uWindDir.x) * flutter * 0.12 * uWind;
  return uWindDir * bend + side;
}
`
