// Ray-marches the cumulus behind the meadow, lit for three times of day.
//   gcc -O3 -march=native -ffast-math -fopenmp clouds.c -lm -o clouds
//   ./clouds noon clouds 1 clouds-noon.f32     (premultiplied linear RGBA, float32)
//   ./clouds noon bank 1 bank-noon.f32         the row of clouds along the horizon
//   ./clouds noon streaks 1 streaks.f32        the thin ice high above, only how much of it, the same all day
// Each is a strip whose ends meet, so the site can let it drift past for ever.
// Uses the same camera as land.py: 1433 px focal length, horizon on row 880.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define X0 -60
#define FOCAL 1433.f
#define N 128
typedef struct { float x, y, z; } V;
static V v(float x, float y, float z) { V a = {x, y, z}; return a; }
static V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static V mul(V a, float s) { return v(a.x * s, a.y * s, a.z * s); }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V norm(V a) { return mul(a, 1.f / sqrtf(dot(a, a) + 1e-12f)); }
static float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static float mixf(float a, float b, float t) { return a + (b - a) * t; }
static float smooth(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

static unsigned rs = 1;
static float rnd(void) { rs ^= rs << 13; rs ^= rs >> 17; rs ^= rs << 5; return (rs & 0xffffff) / 16777216.f; }

// ---- tiling billow noise: 1 at the middle of each puff, 0 in the creases
static float *tex;
static float hash3(int x, int y, int z, int k) {
  unsigned h = (unsigned)(x * 73856093) ^ (unsigned)(y * 19349663) ^ (unsigned)(z * 83492791) ^ (unsigned)(k * 2654435761u);
  h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u; h ^= h >> 16;
  return (h & 0xffffff) / 16777216.f;
}
static float worley(float x, float y, float z, int f) {
  x *= f; y *= f; z *= f;
  int ix = (int)floorf(x), iy = (int)floorf(y), iz = (int)floorf(z); float best = 9;
  for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) {
    int cx = ((ix + a) % f + f) % f, cy = ((iy + b) % f + f) % f, cz = ((iz + c) % f + f) % f;
    float dx = ix + a + hash3(cx, cy, cz, f) - x, dy = iy + b + hash3(cx, cy, cz, f + 7) - y, dz = iz + c + hash3(cx, cy, cz, f + 13) - z;
    float d = dx * dx + dy * dy + dz * dz; if (d < best) best = d;
  }
  return clampf(1.f - sqrtf(best), 0, 1);
}
static void buildTex(void) {
  tex = malloc(sizeof(float) * N * N * N);
  #pragma omp parallel for
  for (int z = 0; z < N; z++) for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
    float a = (x + .5f) / N, b = (y + .5f) / N, c = (z + .5f) / N;
    tex[(z * N + y) * N + x] = .58f * worley(a, b, c, 5) + .28f * worley(a, b, c, 11) + .14f * worley(a, b, c, 23);
  }
}
static float samp(V p, float scale) {
  float x = p.x / scale, y = p.y / scale, z = p.z / scale;
  x = (x - floorf(x)) * N; y = (y - floorf(y)) * N; z = (z - floorf(z)) * N;
  int i = (int)x, j = (int)y, k = (int)z; float fx = x - i, fy = y - j, fz = z - k;
  i &= N - 1; j &= N - 1; k &= N - 1; int i1 = (i + 1) & (N - 1), j1 = (j + 1) & (N - 1), k1 = (k + 1) & (N - 1);
  #define T(a, b, c) tex[((c) * N + (b)) * N + (a)]
  float a = mixf(mixf(T(i, j, k), T(i1, j, k), fx), mixf(T(i, j1, k), T(i1, j1, k), fx), fy);
  float b = mixf(mixf(T(i, j, k1), T(i1, j, k1), fx), mixf(T(i, j1, k1), T(i1, j1, k1), fx), fy);
  return mixf(a, b, fz);
}

// ---- a heap of spheres turned into a distance grid
typedef struct { V lo, hi; float cell; int nx, ny, nz; float *g; float base, amp, wisp; } Cloud;
typedef struct { V c; float r; } Ball;
static Ball balls[200000]; static int nb;
static void puff(V c, float r, int level) {
  balls[nb].c = c; balls[nb++].r = r;
  if (level == 0) return;
  int k = level == 2 ? 7 : 6;
  for (int i = 0; i < k; i++) {
    float a = rnd() * 6.2832f, u = rnd() * 1.35f - .35f, q = sqrtf(fmaxf(0, 1 - u * u)), s = r * (.34f + .24f * rnd());
    puff(add(c, mul(v(cosf(a) * q, sinf(a) * q, u), r * .92f)), s, level - 1);
  }
}
// One cumulus heap. Coordinates in frame pixels at distance D, so clouds go where the picture needs them.
static void heap(float px, float D, float widthPx, float topRow, float base, int count, float taper) {
  float cx = (px - 1100) / FOCAL * D, half = widthPx / FOCAL * D * .5f, top = (880 - topRow) / FOCAL * D, H = top - base;
  for (int i = 0; i < count; i++) {
    float u = (rnd() + rnd() + rnd()) / 1.5f - 1, h = powf(rnd(), 1.25f);
    float env = powf(fmaxf(0, 1 - fabsf(u)), taper);
    float r = H * mixf(.27f, .15f, h) * (.7f + .6f * rnd());
    float z = base + r * .35f + h * fmaxf(0, H * env - r * 1.2f);
    puff(v(cx + u * half * (1 - .25f * h), D + (rnd() - .5f) * half * .9f, z), r, 2);
  }
}
// wisp: 0 for a dense heap, 1 for a thin fair-weather cloud with torn edges
static Cloud bake(float base, float cell, float amp, float wisp) {
  Cloud c; c.wisp = wisp; c.base = base; c.cell = cell; c.amp = amp; c.lo = v(1e9, 1e9, base - 200); c.hi = v(-1e9, -1e9, -1e9);
  for (int i = 0; i < nb; i++) { Ball b = balls[i]; float m = b.r + amp * 1.5f + 2 * cell;
    c.lo.x = fminf(c.lo.x, b.c.x - m); c.lo.y = fminf(c.lo.y, b.c.y - m); c.hi.x = fmaxf(c.hi.x, b.c.x + m); c.hi.y = fmaxf(c.hi.y, b.c.y + m); c.hi.z = fmaxf(c.hi.z, b.c.z + m); }
  c.nx = (int)((c.hi.x - c.lo.x) / cell) + 2; c.ny = (int)((c.hi.y - c.lo.y) / cell) + 2; c.nz = (int)((c.hi.z - c.lo.z) / cell) + 2;
  size_t n = (size_t)c.nx * c.ny * c.nz; c.g = malloc(n * sizeof(float));
  float far = 6 * cell + amp * 2; for (size_t i = 0; i < n; i++) c.g[i] = far;
  #pragma omp parallel for schedule(dynamic, 4)
  for (int k = 0; k < c.nz; k++) {
    float z = c.lo.z + k * cell;
    for (int b = 0; b < nb; b++) {
      Ball q = balls[b]; float R = q.r + far, dz = z - q.c.z; if (fabsf(dz) > R) continue;
      int i0 = (int)fmaxf(0, (q.c.x - R - c.lo.x) / cell), i1 = (int)fminf(c.nx - 1, (q.c.x + R - c.lo.x) / cell + 1);
      int j0 = (int)fmaxf(0, (q.c.y - R - c.lo.y) / cell), j1 = (int)fminf(c.ny - 1, (q.c.y + R - c.lo.y) / cell + 1);
      for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) {
        float dx = c.lo.x + i * cell - q.c.x, dy = c.lo.y + j * cell - q.c.y, d = sqrtf(dx * dx + dy * dy + dz * dz) - q.r;
        float *g = &c.g[((size_t)k * c.ny + j) * c.nx + i], kk = cell * 1.4f, h = fmaxf(kk - fabsf(*g - d), 0) / kk;
        *g = fminf(*g, d) - h * h * kk * .25f;
      }
    }
  }
  fprintf(stderr, "cloud: %d balls, grid %dx%dx%d\n", nb, c.nx, c.ny, c.nz);
  nb = 0; return c;
}
static float sdf(const Cloud *c, V p) {
  float x = (p.x - c->lo.x) / c->cell, y = (p.y - c->lo.y) / c->cell, z = (p.z - c->lo.z) / c->cell;
  x = clampf(x, 0, c->nx - 1.001f); y = clampf(y, 0, c->ny - 1.001f); z = clampf(z, 0, c->nz - 1.001f);
  int i = (int)x, j = (int)y, k = (int)z; float fx = x - i, fy = y - j, fz = z - k;
  const float *g = c->g + ((size_t)k * c->ny + j) * c->nx + i; int sy = c->nx; size_t sz = (size_t)c->nx * c->ny;
  float a = mixf(mixf(g[0], g[1], fx), mixf(g[sy], g[sy + 1], fx), fy), b = mixf(mixf(g[sz], g[sz + 1], fx), mixf(g[sz + sy], g[sz + sy + 1], fx), fy);
  float d = mixf(a, b, fz);
  return fmaxf(d, c->base - p.z);           // the flat underside
}
static float density(const Cloud *c, V p, float d, int fine) {
  float A = c->amp;
  d -= A * 1.5f * (samp(p, A * 11) - .42f);
  if (d > A) return 0;
  d -= A * .62f * (samp(add(p, v(371, 97, 511)), A * 3.7f) - .42f);
  if (fine) d -= A * .26f * (samp(add(p, v(131, 717, 41)), A * 1.25f) - .42f);
  float soft = mixf(A * .16f, A * .5f, smooth(c->base + A * 2.2f, c->base, p.z)) + c->wisp * A * .85f;
  return clampf(-d / soft, 0, 1);
}

// ---- cirrus: thin ice streaks on a high flat sheet
static float vn2(float x, float y, int k) {
  int i = (int)floorf(x), j = (int)floorf(y); float fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return mixf(mixf(hash3(i, j, 0, k), hash3(i + 1, j, 0, k), fx), mixf(hash3(i, j + 1, 0, k), hash3(i + 1, j + 1, 0, k), fx), fy);
}
static float fbm2(float x, float y, int k, int o) { float s = 0, a = .5f, n = 0; for (int i = 0; i < o; i++) { s += a * vn2(x, y, k + i); n += a; a *= .55f; x = x * 2.03f + 3.1f; y = y * 2.03f - 1.7f; } return s / n; }
static float cirrus(V d) {
  if (d.z < .10f) return 0;
  float x = d.x / d.z * 9.f, y = d.y / d.z * 9.f, u = x * .88f + y * .47f, w = -x * .47f + y * .88f;
  float bend = (fbm2(u * .10f, w * .10f, 21, 3) - .5f) * 5.5f; w += bend; u += (fbm2(u * .22f + 9, w * .22f, 31, 3) - .5f) * 3.f;
  float streak = fbm2(u * .13f, w * .95f, 41, 7), fine = fbm2(u * .5f, w * 4.2f, 51, 5), patch = fbm2(u * .075f + 4.4f, w * .12f + 1.3f, 61, 3);
  float v = smooth(.46f, .82f, streak) * smooth(.44f, .66f, patch) * (.45f + .9f * fine);
  return clampf(v, 0, 1) * smooth(.10f, .26f, d.z) * .46f;
}

typedef struct { V dir; V sun, up, low, bounce, haze; float hazeLen, g; } Light;
static float hg(float mu, float g) { float d = 1 + g * g - 2 * g * mu; return (1 - g * g) / (12.566f * d * sqrtf(d)); }

// What one ray picks up on its way through the clouds. Returns how much light still gets past them.
static float march(const Cloud *C, int nc, const Light *L, V eye, V dir, float jit, V *sum) {
  float mu = dot(dir, L->dir), T = 1; V acc = v(0, 0, 0);
  // multiple scattering as a few softened octaves of single scattering
  float ph[6]; for (int o = 0; o < 6; o++) { float k = powf(.55f, o); ph[o] = .72f * hg(mu, .82f * k) + .28f * hg(mu, -.28f * k); }
  for (int q = 0; q < nc && T > .01f; q++) {
    const Cloud *c = &C[q]; float t0 = 0, t1 = 1e9f;
    float o3[3] = {eye.x, eye.y, eye.z}, d3[3] = {dir.x, dir.y, dir.z}, lo[3] = {c->lo.x, c->lo.y, c->lo.z}, hi[3] = {c->hi.x, c->hi.y, c->hi.z};
    for (int a = 0; a < 3; a++) { float i = 1.f / (fabsf(d3[a]) < 1e-6f ? 1e-6f : d3[a]), n = (lo[a] - o3[a]) * i, f = (hi[a] - o3[a]) * i; if (n > f) { float w = n; n = f; f = w; } t0 = fmaxf(t0, n); t1 = fminf(t1, f); }
    if (t0 >= t1) continue;
    float A = c->amp, step = A * .085f, sig = 7.5f / A, t = t0 + step * jit;
    while (t < t1 && T > .01f) {
      V p = add(eye, mul(dir, t)); float d = sdf(c, p);
      if (d > A * 1.35f) { t += fmaxf(d - A * 1.2f, step); continue; }
      float rho = density(c, p, d, 1); if (rho <= .003f) { t += step * 1.15f; continue; }
      // light toward the sun
      float tau = 0, ds = A * .10f, tl = ds * (.4f + .6f * jit);
      for (int i = 0; i < 13; i++) { V r = add(p, mul(L->dir, tl)); float e = sdf(c, r); if (e < A * 1.35f) tau += density(c, r, e, i < 4) * sig * ds; tl += ds; ds *= 1.42f; if (tau > 60) break; }
      float sc = 0, a = 1, b = 1; for (int o = 0; o < 6; o++) { sc += a * ph[o] * expf(-tau * b); a *= .60f; b *= .36f; }
      // open sky: how much room there is around this point
      V up = add(p, v(0, 0, A * 2.2f)), away = add(p, mul(dir, -A * 1.4f)); float ao = .5f * clampf(sdf(c, up) / (A * 2.2f) + .52f, 0, 1) + .5f * clampf(sdf(c, away) / (A * 1.4f) + .30f, 0, 1);
      float hgt = clampf((p.z - c->base) / (A * 9), 0, 1);
      V amb = add(add(mul(L->up, (.25f + .75f * hgt) * ao), mul(L->low, .50f * ao)), mul(L->bounce, (1 - hgt) * .34f * (.4f + .6f * ao)));
      V col = v(L->sun.x * sc + amb.x * .74f, L->sun.y * sc + amb.y * .74f, L->sun.z * sc + amb.z * .74f);
      float hz = 1 - expf(-t / L->hazeLen * mixf(1.6f, .55f, clampf(p.z / 4200.f, 0, 1)));
      col = add(mul(col, 1 - hz), mul(L->haze, hz * .92f));
      float ab = 1 - expf(-rho * sig * step); acc = add(acc, mul(col, ab * T)); T *= 1 - ab; t += step;
    }
  }
  *sum = acc; return T;
}

#ifndef CLOUDS_ONLY // sea.c brings its own
// Every column of a strip looks the same way, as if the camera travelled along with the clouds: a heap is seen
// from the side it would show in column col, and has the size it has dist metres away.
typedef struct { Cloud c; float dist, col; } Heap;
typedef struct { Heap heaps[8]; int n, w, y0, y1; } Strip;
static Strip nearStrip(void) {
  Strip s = {.w = 4096, .y0 = 32, .y1 = 800};
  // Fair-weather clouds, the nearest, flat and thin.
  rs = 4711; heap(1130, 7000, 420, 352, 2200, 60, .7f); s.heaps[s.n++] = (Heap){bake(2200, 22, 84, .55f), 7000, 1130};
  rs = 6655; rnd(); rnd(); heap(2570, 7000, 330, 206, 2750, 34, .7f); heap(2760, 7000, 340, 246, 2750, 30, .9f); s.heaps[s.n++] = (Heap){bake(2750, 24, 84, .62f), 7000, 1130};
  rs = 3434; heap(3560, 7000, 520, 402, 1900, 64, .7f); s.heaps[s.n++] = (Heap){bake(1900, 22, 88, .5f), 7000, 1130};
  // The big one, rising behind the cherry tree when the page opens, and a smaller one that follows it.
  rs = 90210; heap(1700, 9500, 1150, 60, 1050, 46, .85f); heap(1330, 9800, 620, 330, 1050, 22, .9f); heap(2140, 9300, 560, 250, 1050, 20, .9f); s.heaps[s.n++] = (Heap){bake(1050, 42, 150, 0), 9500, 1700};
  rs = 777; heap(2950, 9500, 760, 330, 1050, 30, .85f); heap(3270, 9700, 460, 480, 1050, 16, .9f); s.heaps[s.n++] = (Heap){bake(1050, 40, 140, 0), 9500, 1700};
  return s;
}
static Strip bankStrip(void) {
  Strip s = {.w = 3328, .y0 = 528, .y1 = 816};
  rs = 5150; for (int i = 0; i < 10; i++) heap(-60 + i * 132 + rnd() * 60, 21000 + rnd() * 3500, 380, 650 - rnd() * 92, 1500, 12, .85f); s.heaps[s.n++] = (Heap){bake(1500, 78, 230, .1f), 22500, 560};
  rs = 8080; for (int i = 0; i < 7; i++) heap(2280 + i * 118 + rnd() * 60, 21000 + rnd() * 3500, 360, 690 - rnd() * 80, 1500, 11, .85f); s.heaps[s.n++] = (Heap){bake(1500, 78, 230, .1f), 22500, 560};
  return s;
}
static V through(float px, float py) { return norm(v((px - 1100) / FOCAL, 1, (880 - py) / FOCAL)); }

int main(int argc, char **argv) {
  const char *tod = argv[1]; float s = atof(argv[3]); Light L; float az, el;
  if (!strcmp(tod, "noon")) { az = -64; el = 47; L.sun = v(9.4f, 9.0f, 8.4f); L.up = v(.30f, .50f, .92f); L.low = v(.62f, .80f, 1.0f); L.bounce = v(.34f, .42f, .50f); L.haze = v(.42f, .66f, .97f); L.hazeLen = 42000; }
  else if (!strcmp(tod, "golden")) { az = 26; el = 8; L.sun = v(17.f, 7.6f, 3.1f); L.up = v(.17f, .195f, .39f); L.low = v(.58f, .30f, .26f); L.bounce = v(.40f, .20f, .20f); L.haze = v(.95f, .50f, .36f); L.hazeLen = 52000; }
  else { az = 24; el = 2.5f; L.sun = v(4.6f, 1.55f, 1.12f); L.up = v(.060f, .078f, .19f); L.low = v(.235f, .115f, .155f); L.bounce = v(.17f, .080f, .105f); L.haze = v(.50f, .25f, .28f); L.hazeLen = 52000; }
  az *= .0174533f; el *= .0174533f; L.dir = v(sinf(az) * cosf(el), cosf(az) * cosf(el), sinf(el));

  buildTex();
  int ice = !strcmp(argv[2], "streaks"); Strip S = ice ? (Strip){.w = 3328, .y0 = -820, .y1 = 748} : strcmp(argv[2], "bank") ? nearStrip() : bankStrip();
  int W = (int)(S.w * s), H = (int)((S.y1 - S.y0) * s); float *out = calloc((size_t)W * H * 4, sizeof(float));
  #pragma omp parallel for schedule(dynamic, 6)
  for (int iy = 0; iy < H; iy++) for (int ix = 0; ix < W; ix++) {
    float px = X0 + (ix + .5f) / s, py = S.y0 + (iy + .5f) / s, jit = hash3(ix, iy, 3, 5), T = 1; V acc = v(0, 0, 0);
    for (int i = 0; i < S.n; i++) for (int k = -1; k < 2; k++) { // k: the strip before and the one after reach in at the ends
      const Heap *h = &S.heaps[i]; V part, eye = v((px + k * S.w - h->col) / FOCAL * h->dist, 0, 0);
      float t = march(&h->c, 1, &L, eye, through(h->col, py), jit, &part); acc = add(acc, mul(part, T)); T *= t;
    }
    if (ice) { // it doesn't repeat by itself, so towards the end what lies before the start fades in
      float c = mixf(cirrus(through(px, py)), cirrus(through(px - S.w, py)), smooth(S.w - 760, S.w, px - X0)); acc = v(c, c, c); T = 0;
    }
    float *o = out + ((size_t)iy * W + ix) * 4; o[0] = acc.x; o[1] = acc.y; o[2] = acc.z; o[3] = 1 - T;
  }
  FILE *f = fopen(argv[4], "wb"); int hd[2] = {W, H}; fwrite(hd, 4, 2, f); fwrite(out, 4, (size_t)W * H * 4, f); fclose(f);
  fprintf(stderr, "%s %s %dx%d\n", tod, argv[2], W, H); return 0;
}
#endif
