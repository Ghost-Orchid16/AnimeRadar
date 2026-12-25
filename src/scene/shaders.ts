/*
  One pass over the screen: meadow, hillside, mountains, clouds, sky.
  All the light was worked out beforehand, so this only looks pictures up,
  nudges them with the wind and stacks them. It works from front to back and
  stops as soon as a pixel is covered, so nothing hidden is ever looked up.
  Further down the page, pieces of glass bend a small copy of the result.
*/

const HASH = /* glsl */ `float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`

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
uniform vec4 uBox[6];       // left, top, 1/width, 1/height of streaks, bank, clouds, far, mid, near
uniform float uLod[6];      // mip level for each of them; lookups inside branches can't work it out themselves
uniform vec3 uDrift;        // how far the bank, the clouds and the mist have come, in painting pixels
uniform vec4 uWords;        // where the words are: their middle and half their size, in pixels
uniform vec2 uThin;         // how much thinner clouds get behind them, and how far around them that starts
uniform vec3 uIce;          // colour of the streaks
uniform vec2 uBar;          // the rows of the painting over which they come in, below the bar
uniform vec4 uSun;          // x, y, radius, power
uniform vec3 uSunColour;
uniform float uRays;
uniform sampler2D uBankA, uCloudA, uFarA, uMidA, uNearA, uBankB, uCloudB, uFarB, uMidB, uNearB, uStreaks, uBend, uNoise;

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

${HASH}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 p = uView.xy + px / uCanvas * uView.zw;
  vec2 toSun = p - uSun.xy;
  float r = length(toSun);
  float shine = uSun.w > 0. ? exp(-pow(r / uSun.z, 1.1)) * uSun.w : 0.;
  vec4 sum = vec4(0.);      // the colour so far, and how much of the pixel it covers

  // The meadow. Bent grass shows its lighter side, so gusts travel as light.
  vec2 l = walk(p - uPointer * 1.3, uDolly.z);
  if (l.y > uBox[5].y) {
    float w = textureLod(uBend, l / PAINTING, 0.).r, g = gust(l);
    float d = lean(l, g) * w * 1.25;
    sum = both(uNearA, uNearB, at(l + vec2(d, -abs(d) * .22), uBox[5]), uLod[5]);
    sum.rgb *= 1. + (g - .35) * .22 * w;
  }

  // The hillside with the cherry tree.
  l = walk(p - uPointer * .55, uDolly.y);
  if (sum.a < SOLID && l.y > uBox[4].y) {
    float w = textureLod(uBend, l / PAINTING, 0.).g, g = gust(l);
    vec4 c = both(uMidA, uMidB, at(l + vec2(lean(l * .7, g) * w * .9, 0.), uBox[4]), uLod[4]);
    c.rgb *= 1. + (g - .35) * .10 * w;
    sum += (1. - sum.a) * c;
  }

  // Mist drifting through the valley, and the mountains behind it.
  if (sum.a < SOLID && uMist > 0. && p.y > 700. && p.y < 905.) {
    float m = textureLod(uNoise, vec2((p.x + uDrift.z) * .00045, p.y * .0024), 0.).g;
    float k = smoothstep(.36, .74, m) * smoothstep(700., 838., p.y) * smoothstep(905., 850., p.y) * uMist;
    sum += (1. - sum.a) * k * vec4(uMix > 0. ? mix(uSkyA[4], uSkyB[4], uMix) : uSkyA[4], 1.);
  }
  l = walk(p - uPointer * .2, uDolly.x);
  if (sum.a < SOLID && l.y > uBox[3].y) sum += (1. - sum.a) * both(uFarA, uFarB, at(l, uBox[3]), uLod[3]);

  // Clouds drift past, the farther ones a little slower, and slowly change shape on the way.
  if (sum.a < SOLID) {
    vec2 q = p - uPointer * .1;
    q += (textureLod(uNoise, vec2(p.x + uDrift.z, p.y) * .0007 + uTime * .0021, 0.).rg - .5) * vec2(23., 12.);
    float full = 1.;
    if (uThin.x > 0.) full -= uThin.x * (1. - smoothstep(0., uThin.y, length(max(abs(px - uWords.xy) - uWords.zw, 0.))));
    if (q.y > uBox[2].y) sum += (1. - sum.a) * full * both(uCloudA, uCloudB, at(q + vec2(uDrift.y, 0.), uBox[2]), uLod[2]);
    if (q.y > uBox[1].y) sum += (1. - sum.a) * full * both(uBankA, uBankB, at(q + vec2(uDrift.x, 0.), uBox[1]), uLod[1]);
    float ice = textureLod(uStreaks, at(q + vec2(uDrift.x, 0.), uBox[0]), uLod[0]).r * .5;
    ice *= smoothstep(uBar.x, uBar.y, p.y); // not behind the bar, or the links in it get hard to read
    sum += (1. - sum.a) * full * ice * vec4(uIce, 1.);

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

/*
  A piece of glass: a flat pane with a wide, rounded edge. Through the middle
  the landscape itself shows, and only bright things are toned down. Around the
  edge the view is bent towards the middle, so much that it folds back on
  itself, and blue is bent more than red, which gives the fold its fringes.
*/
export const GLASS_VERT = /* glsl */ `#version 300 es
uniform vec2 uCanvas;       // CSS pixels, like everything here
uniform vec4 uRect;         // the piece: its middle, and half its size
out vec2 vP;                // from its middle

void main() {
  vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * (uRect.zw + 1.);
  gl_Position = vec4((uRect.xy + vP) / uCanvas * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`

export const GLASS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vP;
uniform vec4 uRect;
uniform vec4 uCut;          // corner radius, width of the rounded edge, depth of the glass, canvas pixels per CSS pixel
uniform vec4 uHidden;       // what a picture on the piece covers: its middle, from the middle of the piece, and half its size
uniform sampler2D uView;    // the view behind it, with its smaller copies
uniform vec4 uMap;          // from the canvas to that picture: scale and offset
uniform vec2 uSun;
uniform vec3 uPointer;      // and how much of its light there is
out vec4 outColour;

const float CURVE = 1.6;    // how the bend grows towards the rim: 1 is evenly, more is later
const float SPLIT = .55;    // how far apart the colours get, as a share of the bend
const float KNEE = .24;     // what is lighter than this is toned down, so that the words stay easy to read
const float TOP = .405;     // to this at the most
const float VIVID = 1.14;   // the bent colours are a little stronger
const vec3 WARM = vec3(1., .84, .76);
const vec3 COOL = vec3(.80, .84, 1.);
const vec3 SPECTRUM[5] = vec3[5](vec3(.49, .02, 0.), vec3(.42, .29, 0.), vec3(.09, .38, .09), vec3(0., .29, .42), vec3(0., .02, .49)); // red to blue, together white

${HASH}

vec3 view(vec2 at, float lod) { return textureLod(uView, at * uMap.xy + uMap.zw, lod).rgb; }
float lightOf(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float toned(float light) { return light < KNEE ? light : KNEE + (TOP - KNEE) * (1. - exp((KNEE - light) / (TOP - KNEE))); }

void main() {
  // How far outside the piece this is, and which way is out.
  vec2 q = abs(vP) - uRect.zw + uCut.x;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uCut.x;
  float cover = clamp(.5 - d * uCut.w, 0., 1.);
  vec2 behind = abs(vP - uHidden.xy) - uHidden.zw;
  outColour = vec4(0.);
  if (cover <= 0. || max(behind.x, behind.y) < 0.) return; // sooner done than with a discard
  vec2 here = uRect.xy + vP;
  float light = lightOf(view(here, 0.));
  outColour = vec4(0., 0., 0., 1. - toned(light) / max(light, .001));

  float x = 1. + d / uCut.y;
  if (x > 0.) {
    vec2 way = q.x > 0. && q.y > 0. ? normalize(q) : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
    way *= vec2(vP.x < 0. ? -1. : 1., vP.y < 0. ? -1. : 1.);

    // Bent more and more towards the rim. Where that squeezes the view, a smaller copy of it keeps it from flickering.
    vec2 shift = way * uCut.z * pow(x, CURVE);
    float squeeze = uCut.z * CURVE * pow(x, CURVE - 1.) / uCut.y * uMap.x * float(textureSize(uView, 0).x);
    float lod = log2(max(1., squeeze)) * .9;
    vec3 c = vec3(0.);
    for (int i = 0; i < 5; i++) c += SPECTRUM[i] * view(here - shift * (1. + (float(i) - 2.) * .2 * SPLIT), lod);
    light = lightOf(c);
    c = max(vec3(0.), mix(vec3(light), c, VIVID)) * mix(toned(light), light, x * x * .8) / max(light, .001); // no words are at the rim, so it keeps most of its light

    // The rim catches the low sun, some of it on the far side too, the sky from above, and the pointer.
    float line = smoothstep(-1.6, -.5, d), band = smoothstep(-12., -.8, d) * (1. - line);
    vec2 to = uPointer.xy - here;
    float face = dot(way, normalize(uSun - here));
    float near = pow(max(0., face), 3.), far = pow(max(0., -face), 5.), up = max(0., -way.y);
    float touch = uPointer.z * exp(-dot(to, to) / 52000.) * pow(max(0., dot(way, normalize(to + .001))), 2.);
    c *= 1. - (.12 * band + .10 * line) * (1. - near);
    c += WARM * (line * (.78 * near + .30 * far + .70 * touch) + band * (.30 * near + .05 * far + .16 * touch));
    c += COOL * up * (line * .16 * up + band * .04);
    c += (hash(gl_FragCoord.xy) - .5) / 255.;

    outColour = mix(outColour, vec4(c, 1.), smoothstep(0., .25, x));
  }
  outColour *= cover;
}`
