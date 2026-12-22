import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { buildClouds, buildSky } from './sky'
import { buildMountains, buildTerrain, groundHeight } from './terrain'
import { buildWater } from './water'
import { TREES, buildTrees } from './trees'
import { buildFlowers, buildGrass, type Shared } from './meadow'
import { buildFireflies, buildMotes } from './particles'
import { GradeShader, RaysBlurShader, RaysCombineShader } from './post'
import { smooth } from './noise'

/*
  The hero as a real-time scene. Scrolling sets one number, the progress,
  which moves the camera down out of the sky to the lakeside meadow and
  turns noon into golden hour and then dusk.
*/

export function supportsWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/* ---------- Time of day ---------- */

const COLOR_KEYS = ['zenith', 'mid', 'horizon', 'sun', 'hemiSky', 'hemiGround', 'deep', 'cirrus', 'cloudTint'] as const
const NUM_KEYS = [
  'sunI', 'glow', 'hemiI', 'cirrusAmt', 'cloudMix', 'bloom', 'rays', 'stars',
  'flies', 'motes', 'rim', 'specks', 'cloudShadow', 'sat', 'elevation', 'wind',
] as const
type ColorKey = (typeof COLOR_KEYS)[number]
type NumKey = (typeof NUM_KEYS)[number]
type KeyDef = { at: number; gain: [number, number, number]; lift: [number, number, number] } & Record<ColorKey, string> &
  Record<NumKey, number>

const NOON: Omit<KeyDef, 'at'> = {
  zenith: '#1a5cbd', mid: '#4f9de4', horizon: '#cfe9f7', sun: '#fff3df', hemiSky: '#c2e2ff', hemiGround: '#6f9a4c',
  deep: '#2c6b97', cirrus: '#ffffff', cloudTint: '#ffffff',
  sunI: 3.1, glow: 0.45, hemiI: 2.4, cirrusAmt: 0.35, cloudMix: 0, bloom: 0.3, rays: 0.16, stars: 0, flies: 0, motes: 0,
  rim: 0, specks: 1, cloudShadow: 1, sat: 1.08, elevation: 30, wind: 0.55, gain: [1, 1, 1], lift: [0, 0, 0],
}
const GOLDEN: Omit<KeyDef, 'at'> = {
  zenith: '#3b57a5', mid: '#c48ca3', horizon: '#ffcf8c', sun: '#ffc27c', hemiSky: '#f7caa4', hemiGround: '#6f6a43',
  deep: '#4d5a7c', cirrus: '#ffd0b0', cloudTint: '#ffffff',
  sunI: 2.7, glow: 0.9, hemiI: 1.9, cirrusAmt: 0.45, cloudMix: 1, bloom: 0.6, rays: 0.75, stars: 0, flies: 0, motes: 1,
  rim: 1, specks: 1, cloudShadow: 0.6, sat: 1.12, elevation: 5.5, wind: 0.45, gain: [1.05, 0.99, 0.92], lift: [0.005, 0, 0],
}
const DUSK: Omit<KeyDef, 'at'> = {
  zenith: '#1b2150', mid: '#6b4b78', horizon: '#e7988a', sun: '#ff8a6c', hemiSky: '#6c5b9c', hemiGround: '#2c3450',
  deep: '#262848', cirrus: '#d79aa8', cloudTint: '#c2a8c6',
  sunI: 0.12, glow: 0.8, hemiI: 1.5, cirrusAmt: 0.3, cloudMix: 1, bloom: 0.75, rays: 0.1, stars: 1, flies: 1, motes: 0,
  rim: 0.25, specks: 0.6, cloudShadow: 0, sat: 1.0, elevation: -6, wind: 0.3, gain: [0.96, 0.92, 1.04], lift: [0.012, 0.004, 0.03],
}
const KEYS: KeyDef[] = [
  { ...NOON, at: 0 },
  { ...NOON, at: 0.18, elevation: 26 },
  { ...GOLDEN, at: 0.5 },
  { ...GOLDEN, at: 0.6, elevation: 3 },
  { ...DUSK, at: 0.9 },
]

type Stop = {
  at: number
  colors: Record<ColorKey, THREE.Color>
  nums: Record<NumKey, number>
  gain: THREE.Vector3
  lift: THREE.Vector3
}

const STOPS: Stop[] = KEYS.map((k) => ({
  at: k.at,
  colors: Object.fromEntries(COLOR_KEYS.map((c) => [c, new THREE.Color(k[c])])) as Record<ColorKey, THREE.Color>,
  nums: Object.fromEntries(NUM_KEYS.map((n) => [n, k[n]])) as Record<NumKey, number>,
  gain: new THREE.Vector3(...k.gain),
  lift: new THREE.Vector3(...k.lift),
}))

function makeStop(): Stop {
  return {
    at: 0,
    colors: Object.fromEntries(COLOR_KEYS.map((c) => [c, new THREE.Color()])) as Record<ColorKey, THREE.Color>,
    nums: Object.fromEntries(NUM_KEYS.map((n) => [n, 0])) as Record<NumKey, number>,
    gain: new THREE.Vector3(),
    lift: new THREE.Vector3(),
  }
}

function sampleStops(s: number, out: Stop) {
  let i = 0
  while (i < STOPS.length - 2 && s > STOPS[i + 1].at) i++
  const a = STOPS[i]
  const b = STOPS[i + 1]
  const t = smooth(a.at, b.at, s)
  for (const c of COLOR_KEYS) out.colors[c].copy(a.colors[c]).lerp(b.colors[c], t)
  for (const n of NUM_KEYS) out.nums[n] = a.nums[n] + (b.nums[n] - a.nums[n]) * t
  out.gain.copy(a.gain).lerp(b.gain, t)
  out.lift.copy(a.lift).lerp(b.lift, t)
  return out
}

/* ---------- The world ---------- */

type Options = { lowPower: boolean; still: boolean; onLost?: () => void }

const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** The scene settles at this fraction of the scroll and holds while the page moves on. */
const SETTLE = 0.86

export class World {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(50, 1, 0.5, 5000)
  progress = 0
  private opts: Options
  private canvas: HTMLCanvasElement
  private composer!: EffectComposer
  private bloom!: UnrealBloomPass
  private raysPass!: ShaderPass
  private gradePass!: ShaderPass
  private rtOcc!: THREE.WebGLRenderTarget
  private rtA!: THREE.WebGLRenderTarget
  private rtB!: THREE.WebGLRenderTarget
  private blurQuad!: FullScreenQuad
  private blurMat!: THREE.ShaderMaterial
  private black = new THREE.MeshBasicMaterial({ color: 0x000000 })
  private occluders: THREE.Mesh[] = []
  private tod = makeStop()
  private sunDir = new THREE.Vector3()
  private sunVisible = 1
  private fog = new THREE.FogExp2(0xcfe9f7, 0.00075)
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 2)
  private sun = new THREE.DirectionalLight(0xffffff, 3)
  private shared: Shared & { uOcclusion: { value: number } } = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.85, -0.5).normalize() },
    uWind: { value: 0.5 },
    uSunColor: { value: new THREE.Color() },
    uAmbient: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.00075 },
    uRim: { value: 0 },
    uOcclusion: { value: 0 },
  }
  private sky!: ReturnType<typeof buildSky>
  private clouds!: ReturnType<typeof buildClouds>
  private terrain!: ReturnType<typeof buildTerrain>
  private water!: ReturnType<typeof buildWater>
  private fireflies!: THREE.Points
  private flowers!: THREE.Mesh
  private motes!: THREE.Points
  private pathPos!: THREE.CatmullRomCurve3
  private pathLook!: THREE.CatmullRomCurve3
  private raf = 0
  private running = false
  private lastShadowProgress = -1
  private tmp = new THREE.Vector3()

  private constructor(canvas: HTMLCanvasElement, opts: Options) {
    this.canvas = canvas
    this.opts = opts
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    canvas.addEventListener('webglcontextlost', this.onLost)
    this.camera.layers.enable(1)
    this.scene.fog = this.fog
  }

  static async create(canvas: HTMLCanvasElement, opts: Options) {
    const w = new World(canvas, opts)
    w.buildLights()
    w.sky = buildSky()
    w.scene.add(w.sky.mesh)
    await nextTick()
    w.clouds = buildClouds({ uTime: w.shared.uTime, uOcclusion: w.shared.uOcclusion })
    w.scene.add(w.clouds.group)
    await nextTick()
    const mountains = buildMountains()
    w.scene.add(mountains)
    w.terrain = buildTerrain(TREES)
    w.scene.add(w.terrain.mesh)
    const trees = buildTrees()
    w.scene.add(trees)
    mountains.traverse((o) => o instanceof THREE.Mesh && w.occluders.push(o))
    trees.traverse((o) => o instanceof THREE.Mesh && w.occluders.push(o))
    w.occluders.push(w.terrain.mesh)
    await nextTick()
    w.water = buildWater(opts.lowPower ? 384 : 768)
    w.scene.add(w.water.water)
    // The reflection leaves out the meadow (layer 1): it is never seen in the lake.
    const reflector = w.water.water as unknown as { getReflectionCamera: (c: THREE.Camera) => THREE.Camera }
    reflector.getReflectionCamera(w.camera).layers.set(0)
    await nextTick()
    const grass = buildGrass(opts.lowPower ? 22000 : 72000, w.shared)
    w.flowers = buildFlowers(opts.lowPower ? 900 : 2600, w.shared)
    w.fireflies = buildFireflies(opts.lowPower ? 70 : 160, w.shared.uTime)
    w.motes = buildMotes(opts.lowPower ? 120 : 260, w.shared.uTime)
    for (const o of [grass, w.flowers, w.fireflies, w.motes]) {
      o.layers.set(1)
      w.scene.add(o)
    }
    w.buildPath()
    w.buildPost()
    w.resize()
    return w
  }

  private buildLights() {
    this.scene.add(this.hemi)
    const s = this.sun
    s.castShadow = true
    s.shadow.mapSize.set(1024, 1024)
    const cam = s.shadow.camera
    cam.left = -160
    cam.right = 160
    cam.top = 160
    cam.bottom = -160
    cam.near = 10
    cam.far = 1100
    s.shadow.bias = -0.0006
    s.shadow.radius = 3
    s.shadow.normalBias = 0.05
    s.target.position.set(0, 0, -100)
    this.scene.add(s, s.target)
  }

  private portrait = false

  /** The camera's route. On a tall phone screen it starts turned a little left,
      so the big cloud rises beside the words instead of behind them. */
  private buildPath() {
    const endY = groundHeight(0, -22) + 3
    const turn = this.portrait ? -55 : 0
    this.pathPos = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 34, 46),
      new THREE.Vector3(0, 13, 6),
      new THREE.Vector3(0, endY, -22),
    ])
    this.pathLook = new THREE.CatmullRomCurve3([
      new THREE.Vector3(turn, 150, -300),
      new THREE.Vector3(turn * 0.2, 30, -300),
      new THREE.Vector3(0, endY + 5, -300),
    ])
  }

  private buildPost() {
    const samples = this.opts.lowPower ? 0 : 4
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples })
    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.raysPass = new ShaderPass(RaysCombineShader)
    this.composer.addPass(this.raysPass)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.42, 1.0)
    this.composer.addPass(this.bloom)
    this.gradePass = new ShaderPass(GradeShader)
    this.composer.addPass(this.gradePass)
    this.composer.addPass(new OutputPass())

    const small = { type: THREE.HalfFloatType }
    this.rtOcc = new THREE.WebGLRenderTarget(1, 1, small)
    this.rtA = new THREE.WebGLRenderTarget(1, 1, small)
    this.rtB = new THREE.WebGLRenderTarget(1, 1, small)
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(RaysBlurShader.uniforms),
      vertexShader: RaysBlurShader.vertexShader,
      fragmentShader: RaysBlurShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    })
    this.blurQuad = new FullScreenQuad(this.blurMat)
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth)
    const h = Math.max(1, this.canvas.clientHeight)
    const pr = Math.min(window.devicePixelRatio || 1, this.opts.lowPower ? 1.5 : 1.75)
    this.renderer.setPixelRatio(pr)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    const qw = Math.max(1, Math.round((w * pr) / 4))
    const qh = Math.max(1, Math.round((h * pr) / 4))
    this.rtOcc.setSize(qw, qh)
    this.rtA.setSize(qw, qh)
    this.rtB.setSize(qw, qh)
    const reflector = this.water.water as unknown as { getRenderTarget: () => THREE.WebGLRenderTarget }
    reflector.getRenderTarget().setSize(Math.round(w * pr * 0.5), Math.round(h * pr * 0.5))
    this.camera.aspect = w / h
    this.camera.fov = w / h < 0.8 ? 62 : 50
    this.camera.updateProjectionMatrix()
    const portrait = w / h < 0.8
    if (portrait !== this.portrait) {
      this.portrait = portrait
      this.buildPath()
    }
    for (const p of [this.fireflies, this.motes]) {
      ;(p.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = pr
    }
    if (this.opts.still || !this.running) this.renderFrame(performance.now() / 1000)
  }

  setProgress(p: number) {
    this.progress = Math.min(1, Math.max(0, p))
    if (this.opts.still) this.renderFrame(performance.now() / 1000)
  }

  start() {
    if (this.running || this.opts.still) return
    this.running = true
    const loop = (t: number) => {
      if (!this.running) return
      this.renderFrame(t / 1000)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  /** Renders the scene once at the current progress. */
  renderFrame(time: number) {
    this.update(time)
    this.renderRays()
    this.composer.render()
  }

  private update(time: number) {
    const s = Math.min(1, this.progress / SETTLE)
    const tod = sampleStops(s, this.tod)
    const { colors: c, nums: n } = tod
    this.shared.uTime.value = time

    // Sun
    const el = THREE.MathUtils.degToRad(n.elevation)
    const az = THREE.MathUtils.degToRad(22)
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
    this.sunVisible = smooth(-0.05, 0.02, this.sunDir.y)

    // Sky
    const sk = this.sky.uniforms
    sk.uZenith.value.copy(c.zenith)
    sk.uMid.value.copy(c.mid)
    sk.uHorizon.value.copy(c.horizon)
    sk.uSunDir.value.copy(this.sunDir)
    sk.uSunColor.value.copy(c.sun)
    sk.uGlow.value = n.glow
    sk.uSunVisible.value = this.sunVisible
    sk.uCirrus.value.copy(c.cirrus)
    sk.uCirrusAmt.value = n.cirrusAmt
    sk.uStars.value = n.stars
    sk.uTime.value = time

    // Atmosphere and light
    this.fog.color.copy(c.horizon)
    this.hemi.color.copy(c.hemiSky)
    this.hemi.groundColor.copy(c.hemiGround)
    this.hemi.intensity = n.hemiI
    this.sun.color.copy(c.sun)
    this.sun.intensity = n.sunI * this.sunVisible
    const lightEl = Math.max(el, THREE.MathUtils.degToRad(4))
    this.tmp.set(Math.sin(az) * Math.cos(lightEl), Math.sin(lightEl), -Math.cos(az) * Math.cos(lightEl))
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.tmp, 420)
    if (Math.abs(this.progress - this.lastShadowProgress) > 0.002) {
      this.renderer.shadowMap.needsUpdate = true
      this.lastShadowProgress = this.progress
    }

    // Values shared by the custom shaders (lit the same way as the rest).
    const sh = this.shared
    sh.uSunColor.value.copy(c.sun).multiplyScalar((n.sunI * this.sunVisible) / Math.PI)
    sh.uAmbient.value.copy(c.hemiSky).lerp(c.hemiGround, 0.35).multiplyScalar(n.hemiI / Math.PI)
    sh.uFogColor.value.copy(c.horizon)
    sh.uFogDensity.value = this.fog.density
    sh.uRim.value = n.rim
    sh.uWind.value = n.wind

    this.clouds.uniforms.uMix.value = n.cloudMix
    this.clouds.uniforms.uTint.value.copy(c.cloudTint)

    const wu = this.water.uniforms
    wu.uTime.value = time
    wu.uDeep.value.copy(c.deep)
    wu.uSunDir.value.copy(this.sunDir)
    wu.uSunColor.value.copy(c.sun).multiplyScalar(1.5)
    wu.uSunVisible.value = this.sunVisible
    wu.uFogColor.value.copy(c.horizon)
    wu.uFogDensity.value = this.fog.density

    const tu = this.terrain.uniforms
    tu.uTime.value = time
    tu.uCloudShadow.value = n.cloudShadow
    tu.uSpeckle.value = n.specks

    ;(this.fireflies.material as THREE.ShaderMaterial).uniforms.uAlpha.value = n.flies * 3
    ;(this.motes.material as THREE.ShaderMaterial).uniforms.uAlpha.value = n.motes * 1.1
    ;(this.flowers.material as THREE.ShaderMaterial).uniforms.uGlow.value = n.flies * 0.28

    this.bloom.strength = n.bloom
    const g = this.gradePass.uniforms
    g.uGain.value.copy(tod.gain)
    g.uLift.value.copy(tod.lift)
    g.uSaturation.value = n.sat

    // Camera: down out of the sky to the water's edge.
    const u = s * s * (3 - 2 * s)
    this.pathPos.getPoint(u, this.camera.position)
    this.pathLook.getPoint(u, this.tmp)
    this.camera.lookAt(this.tmp)
    this.camera.updateMatrixWorld()
    this.sky.mesh.position.copy(this.camera.position)
  }

  /** Volumetric light: occlusion buffer, then a radial blur from the sun. */
  private renderRays() {
    const r = this.renderer
    const sunScreen = this.tmp.copy(this.sunDir).multiplyScalar(1000).add(this.camera.position).project(this.camera)
    const reach = Math.max(Math.abs(sunScreen.x), Math.abs(sunScreen.y))
    const onScreen = sunScreen.z < 1 ? 1 - smooth(0.7, 1.4, reach) : 0
    const strength = this.tod.nums.rays * onScreen * this.sunVisible
    this.raysPass.uniforms.uStrength.value = strength
    if (strength < 0.01) {
      this.raysPass.uniforms.tRays.value = this.rtB.texture
      return
    }
    this.blurMat.uniforms.uSun.value.set(sunScreen.x * 0.5 + 0.5, sunScreen.y * 0.5 + 0.5)

    const mask = this.camera.layers.mask
    this.camera.layers.set(0)
    this.sky.uniforms.uOcclusion.value = 1
    this.shared.uOcclusion.value = 1
    const saved = this.occluders.map((m) => m.material)
    for (const m of this.occluders) m.material = this.black
    this.water.water.visible = false

    r.setRenderTarget(this.rtOcc)
    r.clear()
    r.render(this.scene, this.camera)

    this.occluders.forEach((m, i) => (m.material = saved[i]))
    this.water.water.visible = true
    this.sky.uniforms.uOcclusion.value = 0
    this.shared.uOcclusion.value = 0
    this.camera.layers.mask = mask

    this.blurMat.uniforms.tInput.value = this.rtOcc.texture
    this.blurMat.uniforms.uDensity.value = 1
    r.setRenderTarget(this.rtA)
    this.blurQuad.render(r)
    this.blurMat.uniforms.tInput.value = this.rtA.texture
    this.blurMat.uniforms.uDensity.value = 0.45
    r.setRenderTarget(this.rtB)
    this.blurQuad.render(r)
    r.setRenderTarget(null)
    this.raysPass.uniforms.tRays.value = this.rtB.texture
  }

  private onLost = (e: Event) => {
    e.preventDefault()
    this.stop()
    this.opts.onLost?.()
  }

  dispose() {
    this.stop()
    this.canvas.removeEventListener('webglcontextlost', this.onLost)
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
      for (const m of mats) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
        const u = (m as THREE.ShaderMaterial).uniforms
        if (u) for (const k of Object.keys(u)) if (u[k].value instanceof THREE.Texture) u[k].value.dispose()
        m.dispose()
      }
    })
    this.composer.dispose()
    this.rtOcc.dispose()
    this.rtA.dispose()
    this.rtB.dispose()
    this.blurQuad.dispose()
    this.renderer.dispose()
  }
}
