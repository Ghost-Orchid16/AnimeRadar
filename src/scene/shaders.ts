/*
  One pass over the screen: meadow, hillside, mountains, clouds, sky.
  All the light was worked out beforehand, so this only looks pictures up,
  nudges them with the wind and stacks them. It works from front to back and
  stops as soon as a pixel is covered, so nothing hidden is ever looked up.
*/

export const SCREEN_VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(p, 0., 1.);
}`

export const SCENE_FRAG = /* glsl */ `#version 300 es
precision highp float;
out vec4 outColour;

uniform vec2 uCanvas;
uniform vec4 uView;         // x, y, width, height in painting pixels
uniform vec3 uDolly;        // far, mid, near
uniform vec2 uPointer;
uniform float uTime, uWind, uMix, uStars, uMist;
uniform float uRows[5];
uniform vec3 uSkyA[5], uSkyB[5];
uniform vec4 uBox[4];       // left, top, 1/width, 1/height of clouds, far, mid, near
uniform vec4 uLod;          // mip level for each of them; lookups inside branches can't work it out themselves
uniform vec4 uSun;          // x, y, radius, power
uniform vec3 uSunColour;
uniform float uRays;
uniform sampler2D uCloudA, uFarA, uMidA, uNearA, uCloudB, uFarB, uMidB, uNearB, uBend, uNoise;

const float HORIZON = 880.;
const vec2 PAINTING = vec2(2200., 1560.);
const float SOLID = .996;

vec3 gradient(vec3 c[5], float y) {
  vec3 s = c[0];
  for (int i = 1; i < 5; i++) s = mix(s, c[i], clamp((y - uRows[i - 1]) / (uRows[i] - uRows[i - 1]), 0., 1.));
  return s;
}

vec4 both(sampler2D a, sampler2D b, vec2 uv, float lod) {
  vec4 c = textureLod(a, uv, lod);
  return uMix > 0. ? mix(c, textureLod(b, uv, lod), uMix) : c;
}

vec2 at(vec2 p, vec4 box) { return (p - box.xy) * box.zw; }

/** Walking forward spreads a layer out from the foot of the tree. */
vec2 walk(vec2 p, float k) {
  vec2 c = vec2(1745., HORIZON);
  return c + (p - c) / k;
}

/** A gust: a wide, soft patch of noise carried along by the wind. */
float gust(vec2 p) { return smoothstep(.36, .72, textureLod(uNoise, p * vec2(.00034, .0011) + vec2(uWind * .00034, 0.), 0.).r); }

/** How far a leaf at p leans, in painting pixels. */
float lean(vec2 p, float g) {
  float flutter = sin(uTime * 1.7 + p.x * .019 + p.y * .031) * .6 + sin(uTime * 3.1 - p.x * .041 + p.y * .023) * .4;
  return g * 5. + flutter * (.9 + 2. * g);
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 p = uView.xy + px / uCanvas * uView.zw;
  vec2 toSun = p - uSun.xy;
  float r = length(toSun);
  float shine = uSun.w > 0. ? exp(-pow(r / uSun.z, 1.1)) * uSun.w : 0.;
  vec4 sum = vec4(0.);      // the colour so far, and how much of the pixel it covers

  // The meadow. Bent grass shows its lighter side, so gusts travel as light.
  vec2 l = walk(p - uPointer * 1.3, uDolly.z);
  if (l.y > uBox[3].y) {
    float w = textureLod(uBend, l / PAINTING, 0.).r, g = gust(l);
    float d = lean(l, g) * w * 1.25;
    sum = both(uNearA, uNearB, at(l + vec2(d, -abs(d) * .22), uBox[3]), uLod.w);
    sum.rgb *= 1. + (g - .35) * .22 * w;
  }

  // The hillside with the cherry tree.
  l = walk(p - uPointer * .55, uDolly.y);
  if (sum.a < SOLID && l.y > uBox[2].y) {
    float w = textureLod(uBend, l / PAINTING, 0.).g, g = gust(l);
    vec4 c = both(uMidA, uMidB, at(l + vec2(lean(l * .7, g) * w * .9, 0.), uBox[2]), uLod.z);
    c.rgb *= 1. + (g - .35) * .10 * w;
    sum += (1. - sum.a) * c;
  }

  // Mist drifting through the valley, and the mountains behind it.
  if (sum.a < SOLID && uMist > 0. && p.y > 700. && p.y < 905.) {
    float m = textureLod(uNoise, vec2(p.x * .00045 + uTime * .0016, p.y * .0024), 0.).g;
    float k = smoothstep(.36, .74, m) * smoothstep(700., 838., p.y) * smoothstep(905., 850., p.y) * uMist;
    sum += (1. - sum.a) * k * vec4(uMix > 0. ? mix(uSkyA[4], uSkyB[4], uMix) : uSkyA[4], 1.);
  }
  l = walk(p - uPointer * .2, uDolly.x);
  if (sum.a < SOLID && l.y > uBox[1].y) sum += (1. - sum.a) * both(uFarA, uFarB, at(l, uBox[1]), uLod.y);

  if (sum.a < SOLID) {
    // Clouds drift, and slowly change shape on the way.
    vec2 q = at(p - uPointer * .1, uBox[0]);
    q += (textureLod(uNoise, p * .0007 + uTime * .0021, 0.).rg - .5) * vec2(.010, .007);
    q.x += uTime * .00042;
    sum += (1. - sum.a) * both(uCloudA, uCloudB, q, uLod.x);

    // The sky, the light around the sun, and the first stars.
    vec3 sky = gradient(uSkyA, p.y);
    if (uMix > 0.) sky = mix(sky, gradient(uSkyB, p.y), uMix);
    sky = 1. - (1. - sky) * (1. - uSunColour * shine);
    if (uStars > 0. && p.y < 620.) {
      vec2 cell = floor(p / 46.), f = p / 46. - cell;
      float h = hash(cell);
      vec2 o = vec2(hash(cell + 7.1), hash(cell + 3.7)) * .8 + .1;
      float d = length((f - o) * 46.) * uCanvas.x / uView.z;
      float s = smoothstep(1.5, .3, d / (.7 + h * .6)) * step(.52, h) * (.55 + .45 * sin(uTime * (1. + h * 2.) + h * 40.));
      sky += vec3(1., .95, .88) * s * uStars * smoothstep(620., -200., p.y) * .85;
    }
    sum.rgb += (1. - sum.a) * sky;
  }

  // Sunlight spilling over everything, with a few shafts through the branches.
  vec3 col = clamp(sum.rgb, 0., 1.);
  float veil = shine * .38;
  if (uRays > 0.) {
    float a = atan(toSun.y, toSun.x) * .47746;          // three times round the noise, so the ends meet
    float beam = smoothstep(.44, .80, textureLod(uNoise, vec2(a, uTime * .006), 0.).b);
    veil += beam * exp(-r / 520.) * smoothstep(40., 260., r) * uRays;
  }
  col = 1. - (1. - col) * (1. - uSunColour * veil);

  // Half a step of noise hides the bands an 8-bit gradient would show.
  outColour = vec4(col + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`

/* Petals: a few dozen small quads that tumble in three dimensions. */
export const PETAL_VERT = /* glsl */ `#version 300 es
uniform vec4 uSeeds[46];
uniform vec2 uSize;         // CSS pixels
uniform float uTime, uBlow, uDrop, uShift, uUnit, uFade;
out vec2 vP;
out float vShade, vSoft, vTint, vFade;

void main() {
  vec4 aSeed = uSeeds[gl_InstanceID];
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float close = step(.92, aSeed.w);                       // a few pass right by the lens
  float depth = mix(aSeed.z, 1.6, close);
  float size = mix(3.6, 8.5, aSeed.z * aSeed.z) * mix(1., 2.4, close) * uUnit;
  vec2 room = uSize + 140.;
  float pace = .45 + .75 * depth;
  vec2 pos = vec2(
    aSeed.x * room.x - uBlow * pace + sin(uTime * (.5 + aSeed.y) + aSeed.w * 40.) * 16.,
    aSeed.y * room.y + uDrop * pace * (.7 + .6 * aSeed.x) - uShift * depth
  );
  pos = mod(pos, room) - 70.;
  float roll = aSeed.w * 6.283 + uTime * mix(.5, 1.5, aSeed.x) * (aSeed.y > .5 ? 1. : -1.);
  float tilt = aSeed.x * 6.283 + uTime * mix(.9, 2.1, aSeed.y);
  vec2 q = corner * size * vec2(.82, 1.);
  q.y *= mix(.28, 1., abs(cos(tilt)));
  q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
  gl_Position = vec4((pos + q) / uSize * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  vP = corner;
  vShade = cos(tilt) > 0. ? 1. : .84;
  vSoft = mix(.10, .55, close);
  vTint = fract(aSeed.w * 7.3);
  vFade = 1. - uFade * smoothstep(.86, .99, pos.y / uSize.y); // gone before the end of the scene cuts them off
}`

export const PETAL_FRAG = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vP;
in float vShade, vSoft, vTint, vFade;
uniform vec3 uLight;
out vec4 outColour;

void main() {
  // Narrow at the stem, round at the far end, with the small notch cherry petals have.
  float y = vP.y * .5 + .5;
  float half_ = .92 * sqrt(max(0., y * (1.06 - y))) * (1.15 + .55 * y);
  float notch = .94 - .20 * exp(-vP.x * vP.x * 60.);
  float a = smoothstep(vSoft, -vSoft * .4, abs(vP.x) - half_ + vSoft * .3) * smoothstep(notch, notch - vSoft - .04, y);
  vec3 c = mix(vec3(.93, .58, .69), mix(vec3(1., .90, .93), vec3(.98, .80, .87), vTint), smoothstep(-.1, .5, y));
  c *= vShade * (.94 + .06 * cos(vP.x * 9.)) * uLight;
  a *= vFade * (vSoft > .3 ? .72 : .96);
  outColour = vec4(c * a, a);
}`

/* Fireflies over the grass once the light has gone. */
export const FLY_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec4 aSeed;
uniform vec2 uSize;
uniform float uTime, uHorizon, uUnit;
out vec2 vP;
out float vGlow;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float near = aSeed.z * aSeed.z;
  vec2 pos = vec2(aSeed.x * uSize.x, mix(uHorizon + 18., uSize.y, pow(aSeed.y, .8)));
  pos += vec2(sin(uTime * (.21 + aSeed.z * .2) + aSeed.w * 30.) * 46., sin(uTime * (.33 + aSeed.x * .2) + aSeed.y * 30.) * 24.) * (.5 + near);
  float pulse = sin(uTime * (.7 + aSeed.w * .8) + aSeed.x * 50.);
  vGlow = pow(max(0., pulse), 2.5);
  gl_Position = vec4((pos + corner * mix(9., 22., near) * uUnit) / uSize * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  vP = corner;
}`

export const FLY_FRAG = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vP;
in float vGlow;
uniform float uFade;
out vec4 outColour;

void main() {
  float r = length(vP);
  float g = exp(-r * r * 90.) + .30 * exp(-r * r * 9.) * smoothstep(1., .6, r);
  outColour = vec4(vec3(1., .82, .45) * g * vGlow * uFade, 0.);
}`
