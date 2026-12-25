// Ray-traces the sunset sea behind the moments: wind waves, a sheet of evening
// cloud and a low bank on the horizon, all reflected in the water.
//   gcc -O3 -march=native -ffast-math -fopenmp sea.c -lm -o sea
//   ./sea 1 96 sea.f32     (scale of the 2400 px frame, samples per pixel; linear RGBA, float32)
#define CLOUDS_ONLY
#include "clouds.c"
#include <complex.h>
#define FW 2400
#define FH 1320
#define SF 2040.f  // focal length in frame pixels
#define HORIZON 851.f
#define CAM 3.1f   // metres above the water
#define SUN_EL 3.2f
#define DEG .0174533f

// ---- waves: three tiling patches, long to short, each made from its own band of the wind spectrum
typedef struct { int n; float size; float *h, *sx, *sy, hi; } Sea;
static void fft(float complex *a, int n) {
  for (int i = 1, j = 0; i < n; i++) { int b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { float complex t = a[i]; a[i] = a[j]; a[j] = t; } }
  for (int l = 2; l <= n; l <<= 1) { float complex wl = cexpf(I * 6.2831853f / l);
    for (int i = 0; i < n; i += l) { float complex w = 1; for (int k = 0; k < l / 2; k++) { float complex u = a[i + k], q = a[i + k + l / 2] * w; a[i + k] = u + q; a[i + k + l / 2] = u - q; w *= wl; } } }
}
static void fft2(float complex *a, int n) {
  #pragma omp parallel for
  for (int y = 0; y < n; y++) fft(a + (size_t)y * n, n);
  #pragma omp parallel for
  for (int x = 0; x < n; x++) { float complex c[2048]; for (int y = 0; y < n; y++) c[y] = a[(size_t)y * n + x]; fft(c, n); for (int y = 0; y < n; y++) a[(size_t)y * n + x] = c[y]; }
}
static float gauss(void) { return sqrtf(-2 * logf(rnd() + 1e-7f)) * cosf(6.2832f * rnd()); }
static float bil(const float *g, int n, float x, float y) { // x, y in cells, wrapping
  float fx = floorf(x), fy = floorf(y); int i = (int)fx & (n - 1), j = (int)fy & (n - 1), i1 = (i + 1) & (n - 1), j1 = (j + 1) & (n - 1); fx = x - fx; fy = y - fy;
  return mixf(mixf(g[j * n + i], g[j * n + i1], fx), mixf(g[j1 * n + i], g[j1 * n + i1], fx), fy);
}
// from, to: wavelengths in metres. steep: how sloped this band is on average. chop: how far crests are pinched together.
static Sea waves(int n, float size, float from, float to, float steep, float chop, float wind, unsigned seed) {
  Sea s = {n, size}; size_t N2 = (size_t)n * n; rs = seed; float kc = 6.2832f / size, L = 2.2f; double mss = 0;
  float complex *h = calloc(N2, sizeof *h), *dx = calloc(N2, sizeof *dx), *dy = calloc(N2, sizeof *dy);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
    float kx = (i < n / 2 ? i : i - n) * kc, ky = (j < n / 2 ? j : j - n) * kc, k = sqrtf(kx * kx + ky * ky); float g1 = gauss(), g2 = gauss(); if (k < 1e-6f) continue;
    float lam = 6.2832f / k, band = smooth(to * .75f, to * 1.25f, lam) * (1 - smooth(from * .8f, from * 1.25f, lam)); if (band <= 0) continue;
    float c = (kx * sinf(wind) + ky * cosf(wind)) / k, dir = (.16f + .84f * c * c) * (c < 0 ? .35f : 1);
    float P = expf(-1 / (k * k * L * L)) / (k * k * k * k) * dir * band; float complex z = (g1 + I * g2) * sqrtf(P);
    h[(size_t)j * n + i] = z; mss += P * k * k * 2;
  }
  float amp = steep / sqrtf(mss * .5);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
    float kx = (i < n / 2 ? i : i - n) * kc, ky = (j < n / 2 ? j : j - n) * kc, k = sqrtf(kx * kx + ky * ky) + 1e-6f; size_t q = (size_t)j * n + i;
    h[q] *= amp; dx[q] = -I * kx / k * h[q]; dy[q] = -I * ky / k * h[q];
  }
  fft2(h, n); fft2(dx, n); fft2(dy, n);
  float *H = malloc(N2 * 4), *X = malloc(N2 * 4), *Y = malloc(N2 * 4); for (size_t q = 0; q < N2; q++) { H[q] = crealf(h[q]); X[q] = crealf(dx[q]); Y[q] = crealf(dy[q]); }
  free(h); free(dx); free(dy); s.h = malloc(N2 * 4); s.sx = malloc(N2 * 4); s.sy = malloc(N2 * 4); float m = size / n, top = 0;
  // Pinch the crests: find which point of the smooth wave ends up at each cell.
  #pragma omp parallel for reduction(max : top)
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
    float x = i, y = j; for (int it = 0; it < 9; it++) { float ax = i - chop * bil(X, n, x, y) / m, ay = j - chop * bil(Y, n, x, y) / m; x = .5f * (x + ax); y = .5f * (y + ay); }
    float e = bil(H, n, x, y); s.h[(size_t)j * n + i] = e; top = fmaxf(top, fabsf(e));
  }
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { int a = (i + 1) & (n - 1), b = (i - 1) & (n - 1), c = (j + 1) & (n - 1), d = (j - 1) & (n - 1);
    s.sx[(size_t)j * n + i] = (s.h[(size_t)j * n + a] - s.h[(size_t)j * n + b]) / (2 * m); s.sy[(size_t)j * n + i] = (s.h[(size_t)c * n + i] - s.h[(size_t)d * n + i]) / (2 * m); }
  s.hi = top; free(H); free(X); free(Y); fprintf(stderr, "waves %.2f-%.2f m, up to %.2f m high\n", to, from, top); return s;
}
static Sea A, B, D;
static float at(const Sea *s, const float *g, float x, float y) { float c = s->n / s->size; return bil(g, s->n, x * c, y * c); }
// Patches of rougher and smoother water, as the breeze passes.
static float gusts(float x, float y) { return mixf(.55f, 1.3f, smooth(.3f, .72f, fbm2(x / 46.f + 7, y / 120.f, 91, 4))); }
static float height(float x, float y) { return at(&A, A.h, x, y) + at(&B, B.h, x * .97f + y * .24f, -x * .24f + y * .97f); }

// ---- the sky, in linear light. Angles in degrees, measured from the sun.
static V gradient(float el, float az) {
  static const float e[] = {-2, 0, 2.2f, 5, 8.5f, 13, 20, 34, 60};
  static const V c[] = {{.86f, .285f, .135f}, {.98f, .335f, .145f}, {.95f, .345f, .165f}, {.68f, .262f, .205f}, {.385f, .178f, .215f}, {.190f, .112f, .190f}, {.086f, .072f, .155f}, {.038f, .046f, .112f}, {.024f, .034f, .084f}};
  int i = 0; while (i < 7 && el > e[i + 1]) i++; float t = clampf((el - e[i]) / (e[i + 1] - e[i]), 0, 1); V g = add(mul(c[i], 1 - t), mul(c[i + 1], t));
  float s = 1 - expf(-az * az / (2 * 34.f * 34.f)); return v(g.x * mixf(1, .50f, s), g.y * mixf(1, .58f, s), g.z * mixf(1, .86f, s));
}
static V sunDir;
static V air(V d) { // everything but the disc
  float el = asinf(clampf(d.z, -1, 1)) / DEG, az = atan2f(d.x, d.y) / DEG, th = acosf(clampf(dot(d, sunDir), -1, 1)) / DEG;
  float a = 3.4f * expf(-th / 1.15f) + 1.0f * expf(-th / 4.2f) + .30f * expf(-th / 13.f);
  return add(gradient(el, az), mul(v(1, .49f, .17f), a));
}

// ---- a thin broken sheet of cloud, lit from underneath by the low sun
#define SB 3300.f
#define ST 3800.f
static V sheetSun;
static float sheet(V p, int fine) {
  float u = (p.z - SB) / (ST - SB); if (u <= 0 || u >= 1) return 0;
  // Clear over the middle, where the words go, and thicker to the sides.
  float side = fabsf(p.x) / (p.y + 1), patch = fbm2(p.x / 11000 + 5.1f, p.y / 17000 + .37f, 71, 4) + .30f * smooth(.10f, .52f, side) - .06f;
  float cover = smooth(.43f, .74f, patch); if (cover <= .01f) return 0;
  float cell = samp(v(p.x + .35f * p.y, p.y * .72f, p.z * 1.5f), 4700); if (fine) cell += .40f * (samp(v(p.x, p.y, p.z), 1330) - .40f) + .16f * (samp(p, 410) - .40f);
  float d = cell - mixf(.80f, .33f, cover); return clampf(d * 4.2f, 0, 1) * smooth(0, .22f, u) * smooth(1, .5f, u);
}
static float sheetMarch(V d, float jit, V *sum) {
  *sum = v(0, 0, 0); if (d.z < .052f) return 1;
  float t0 = SB / d.z, t1 = ST / d.z, step = (t1 - t0) / 44, T = 1, mu = dot(d, sheetSun), ph[4]; for (int o = 0; o < 4; o++) { float k = powf(.6f, o); ph[o] = .75f * hg(mu, .80f * k) + .25f * hg(mu, -.2f * k); }
  float fade = smooth(.052f, .125f, d.z);
  for (float t = t0 + step * jit; t < t1 && T > .02f; t += step) {
    V p = mul(d, t); float rho = sheet(p, 1); if (rho <= .003f) continue;
    float tau = 0, ds = 70, tl = ds * (.3f + .7f * jit); for (int i = 0; i < 8; i++) { tau += sheet(add(p, mul(sheetSun, tl)), i < 2) * .0062f * ds; tl += ds; ds *= 1.5f; }
    float sc = 0, a = 1, b = 1; for (int o = 0; o < 4; o++) { sc += a * ph[o] * expf(-tau * b); a *= .62f; b *= .34f; }
    float low = 1 - clampf((p.z - SB) / (ST - SB), 0, 1);
    V col = v(6.4f * sc + .032f + .070f * low, 1.72f * sc + .034f + .026f * low, 1.02f * sc + .080f + .032f * low);
    float hz = 1 - expf(-t / 60000); V h = air(d); col = add(mul(col, 1 - hz), mul(h, hz));
    float ab = 1 - expf(-rho * .0062f * step); *sum = add(*sum, mul(col, ab * T)); T *= 1 - ab;
  }
  *sum = mul(*sum, fade); return 1 - (1 - T) * fade;
}

static Cloud bank[2]; static Light low;
static V heaven(V d, float jit, int disc) {
  V c = air(d); float th = acosf(clampf(dot(d, sunDir), -1, 1)) / DEG;
  if (disc) { float s = smooth(.50f, .44f, th); c = add(c, mul(v(58, 40, 19), s)); }
  float ci = cirrus(v(d.x, d.y, d.z)) * .8f; c = add(mul(c, 1 - ci), mul(v(.78f, .27f, .24f), ci));
  V s; float T = sheetMarch(d, jit, &s); c = add(mul(c, T), s);
  T = march(bank, 1, &low, v(0, 0, 0), d, jit, &s); return add(mul(c, T), s);
}

// The water mostly mirrors directions the picture never shows, so the whole sky is kept at low resolution.
#define PW 720
#define PH 300
static V *pano;
static V mirrored(V d) {
  float az = atan2f(d.x, d.y) / DEG, el = asinf(clampf(d.z, 0, 1)) / DEG, x = clampf((az + 90) / 180 * PW - .5f, 0, PW - 1.01f), y = clampf(el / 75 * PH - .5f, 0, PH - 1.01f); int i = (int)x, j = (int)y; float fx = x - i, fy = y - j;
  V *p = pano + (size_t)j * PW + i; return add(mul(add(mul(p[0], 1 - fx), mul(p[1], fx)), 1 - fy), mul(add(mul(p[PW], 1 - fx), mul(p[PW + 1], fx)), fy));
}

static V water(V d, float *seed) {
  // Where this ray meets the waves
  float reach = A.hi + B.hi, down = -d.z, t0 = fmaxf(0, (CAM - reach) / down), t1 = (CAM + reach) / down, t; int near = t0 < 320;
  if (near) {
    int n = 90; float dt = (t1 - t0) / n, a = t0; t = t1;
    for (int i = 1; i <= n; i++) { float b = t0 + dt * i; if (CAM + d.z * b < height(d.x * b, d.y * b)) { for (int k = 0; k < 9; k++) { float m = .5f * (a + b); if (CAM + d.z * m < height(d.x * m, d.y * m)) b = m; else a = m; } t = b; break; } a = b; }
  } else t = mixf(t0, t1, seed[0]);
  float x = d.x * t, y = d.y * t, g = gusts(x, y), u = x * .97f + y * .24f, w = -x * .24f + y * .97f, bx = at(&B, B.sx, u, w), by = at(&B, B.sy, u, w);
  float X = x * .88f - y * .47f, Y = x * .47f + y * .88f, cx = at(&D, D.sx, X, Y), cy = at(&D, D.sy, X, Y);
  // Small ripples blur together with distance; what is lost comes back as roughness.
  float keep = 1.f / (1 + t * t / (90.f * 90.f));
  float sx = at(&A, A.sx, x, y) + g * (bx * .97f - by * .24f) + g * keep * (cx * .88f + cy * .47f), sy = at(&A, A.sy, x, y) + g * (bx * .24f + by * .97f) + g * keep * (-cx * .47f + cy * .88f);
  V n = norm(v(-sx, -sy, 1)); float c = -dot(d, n);
  if (!near && c <= .0004f) return v(-1, 0, 0); // the far side of a wave
  c = clampf(c, .003f, 1); V r = add(d, mul(n, 2 * c)); float twice = 1; if (r.z < 0) { r.z = -r.z; twice = .72f; }
  r.z = fmaxf(r.z, .004f); r = norm(r);
  float F = .021f + .979f * powf(1 - c, 5), th = acosf(clampf(dot(r, sunDir), -1, 1)) / DEG, sg = mixf(.95f, 2.1f, 1 - keep);
  V sky = add(mirrored(r), mul(v(1, .53f, .19f), 46.f * (.95f * .95f) / (sg * sg) * expf(-th * th / (2 * sg * sg))));
  float crest = clampf(height(x, y) / reach + .2f, 0, 1), through = powf(clampf(dot(d, v(0, 1, 0)), 0, 1), 6) * crest * crest * smooth(.02f, .25f, -sy);
  V body = add(v(.0050f, .0135f, .0270f), mul(v(.10f, .085f, .060f), through)), col = add(mul(sky, F * twice), mul(body, 1 - F));
  float hz = (1 - expf(-t / 3600.f)) * .55f; col = add(mul(col, 1 - hz), mul(gradient(.4f, atan2f(d.x, d.y) / DEG), hz * .8f));
  return col;
}

int main(int argc, char **argv) {
  float s = atof(argv[1]); int spp = atoi(argv[2]);
  sunDir = v(0, cosf(SUN_EL * DEG), sinf(SUN_EL * DEG)); sheetSun = norm(v(.05f, 1, -.105f));
  low.dir = sunDir; low.sun = v(9.5f, 3.5f, 1.25f); low.up = v(.055f, .062f, .135f); low.low = v(.130f, .062f, .088f); low.bounce = v(.17f, .070f, .065f); low.haze = v(.72f, .27f, .19f); low.hazeLen = 60000;
  buildTex();
  // The bank keeps clear of the sun. Same coordinates as the meadow's clouds: horizon on row 880, centre at 1100.
  rs = 2718; heap(330, 27000, 420, 742, 950, 26, .8f); heap(560, 29000, 330, 790, 950, 18, .8f);
  heap(1640, 28500, 400, 776, 950, 22, .8f); heap(1900, 27000, 460, 716, 950, 28, .8f);
  bank[0] = bake(950, 66, 210, .12f);
  A = waves(1024, 150, 24, 1.05f, .088f, 1.05f, .35f, 11); B = waves(512, 18.7f, 1.05f, .14f, .074f, .8f, -.25f, 23); D = waves(512, 2.31f, .14f, .016f, .062f, .4f, .1f, 37);

  pano = malloc(sizeof(V) * PW * PH);
  #pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < PH; j++) for (int i = 0; i < PW; i++) { float az = ((i + .5f) / PW * 180 - 90) * DEG, el = (j + .5f) / PH * 75 * DEG; pano[(size_t)j * PW + i] = heaven(v(sinf(az) * cosf(el), cosf(az) * cosf(el), sinf(el)), hash3(i, j, 9, 2), 0); }

  int W = (int)(FW * s), H = (int)(FH * s), skySpp = spp < 6 ? spp : 6; float *out = calloc((size_t)W * H * 4, 4);
  #pragma omp parallel for schedule(dynamic, 3)
  for (int iy = 0; iy < H; iy++) for (int ix = 0; ix < W; ix++) {
    V sum = v(0, 0, 0); float n = 0; int sea = (iy + 1) / s > HORIZON, k = sea ? spp : skySpp, q = (int)ceilf(sqrtf(k));
    for (int i = 0; i < k; i++) {
      float a = hash3(ix, iy, i, 1), b = hash3(ix, iy, i, 2), px = (ix + (i % q + a) / q) / s, py = (iy + (i / q + b) / ((k + q - 1) / q)) / s;
      V d = norm(v((px - FW * .5f) / SF, 1, (HORIZON - py) / SF)), c;
      if (d.z > -.00045f) c = heaven(d, hash3(ix, iy, i, 5), 1);
      else { float seed[1] = {hash3(ix, iy, i, 7)}; c = water(d, seed); if (c.x < 0) continue; }
      float m = fmaxf(c.x, fmaxf(c.y, c.z)); if (m > 60) c = mul(c, 60 / m); // no lone sparks
      sum = add(sum, c); n++;
    }
    float *o = out + ((size_t)iy * W + ix) * 4, f = n ? 1 / n : 0; o[0] = sum.x * f; o[1] = sum.y * f; o[2] = sum.z * f; o[3] = 1;
  }
  FILE *f = fopen(argv[3], "wb"); int hd[2] = {W, H}; fwrite(hd, 4, 2, f); fwrite(out, 4, (size_t)W * H * 4, f); fclose(f); fprintf(stderr, "sea %dx%d\n", W, H); return 0;
}
