// Real-time studio-grade WebGL 3D reactive chip stage for /play/.
// Dynamically imported only on /play/ so non-/play/ pages never bundle Three.js.

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { PlayCircuitId } from './puzzles.ts'
import { REACTIVE_MODELS, type ReactiveView } from './reactive.ts'

export interface Chip3DOptions {
  container: HTMLElement
  reducedMotion: boolean
  onReady?: (circuit: PlayCircuitId) => void
  onLoading?: (circuit: PlayCircuitId) => void
  onError?: (err: unknown) => void
}

export interface Chip3DController {
  setState(view: ReactiveView): void
  setReducedMotion(reduced: boolean): void
  dispose(): void
}

interface CameraPreset {
  pos: [number, number, number]
  target: [number, number, number]
  fov: number
  swayX: number
  swayY: number
  swayZ: number
}

const CAMERA_PRESETS: Record<PlayCircuitId, CameraPreset> = {
  sevenseg: { pos: [0.35, 3.05, 4.35], target: [-0.18, 0.42, 0.0], fov: 34, swayX: 0.22, swayY: 0.05, swayZ: 0.1 },
  adder: { pos: [0.0, 3.45, 4.55], target: [0.0, 0.28, 0.0], fov: 34, swayX: 0.26, swayY: 0.05, swayZ: 0.12 },
  multiplier: { pos: [-1.55, 3.85, 4.45], target: [0.0, 0.25, 0.0], fov: 34, swayX: 0.28, swayY: 0.06, swayZ: 0.14 },
  limiter: { pos: [-2.25, 2.85, 4.05], target: [0.0, 0.52, 0.0], fov: 34, swayX: 0.2, swayY: 0.05, swayZ: 0.1 },
  counter: { pos: [0.0, 3.65, 4.35], target: [0.0, 0.32, 0.0], fov: 34, swayX: 0.26, swayY: 0.05, swayZ: 0.12 },
}

const C_CYAN = new Color('#2ce6ff')
const C_CYAN_BRIGHT = new Color('#9ef5ff')
const C_VIOLET = new Color('#8b6eff')
const C_VIOLET_SOFT = new Color('#a78bfa')
const C_AMBER = new Color('#ffae4a')
const C_EMERALD = new Color('#3ee39b')
const C_RED = new Color('#ff425e')
const C_WHITE_CYAN = new Color('#d6fbff')
const C_DIM_SEG = new Color('#0e1624')
const C_DIM_RAIL = new Color('#142034')
const C_DIM_VIOLET = new Color('#1a1830')
const C_DIM_AMBER = new Color('#221a12')
const C_DIM_PIP = new Color('#131e24')
const C_TMP = new Color()
const C_TMP2 = new Color()

const COUNTER_CELL_POS: [number, number, number][] = [
  [0, 0.42, -1.08],
  [-0.935, 0.42, 0.54],
  [0.935, 0.42, 0.54],
]
const COUNTER_CELL_COLS = [C_VIOLET, C_CYAN, C_EMERALD]

interface PulseOrb {
  points: Vector3[]
  segLengths: number[]
  totalLen: number
  elapsed: number
  duration: number
  mesh: Mesh
  halo: Sprite
  trail: Sprite[]
  color: Color
  lightIdx: number
  baseScale: number
}

interface ShockRing {
  mesh: Mesh
  mat: MeshBasicMaterial
  elapsed: number
  duration: number
  maxScale: number
}

interface CircuitRig {
  circuit: PlayCircuitId
  group: Group
  nodes: Map<string, Object3D>
  mats: Map<string, MeshStandardMaterial>
  sprites: Record<string, Sprite>
  lights: Record<string, PointLight>
  dpFlash: number
  mergeFlash: number
  mulWaveFlash: number
  capsuleAnim: {
    active: boolean
    elapsed: number
    duration: number
    blocked: boolean
    resetWave: boolean
    impactFired: boolean
  }
  rotorAngle: number
  rotorTarget: number
  lastCounterSlot: number
  blinkFlash: number
}

function makeGlowTexture(): CanvasTexture {
  const size = 64
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0.0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.16, 'rgba(255,255,255,0.62)')
    g.addColorStop(0.42, 'rgba(255,255,255,0.20)')
    g.addColorStop(0.72, 'rgba(255,255,255,0.04)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeSoftRingTexture(): CanvasTexture {
  const size = 128
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0.0, 'rgba(255,255,255,0.0)')
    g.addColorStop(0.48, 'rgba(255,255,255,0.0)')
    g.addColorStop(0.68, 'rgba(255,255,255,0.65)')
    g.addColorStop(0.76, 'rgba(255,255,255,0.92)')
    g.addColorStop(0.86, 'rgba(255,255,255,0.32)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeFloorAlphaTexture(): CanvasTexture {
  const size = 128
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)')
    g.addColorStop(0.55, 'rgba(255,255,255,0.85)')
    g.addColorStop(0.85, 'rgba(255,255,255,0.2)')
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return new CanvasTexture(c)
}

/** Tune RoomEnvironment into Pinout's dark obsidian/silver/violet/cyan hardware studio. */
function tuneStudioRoom(room: RoomEnvironment): void {
  room.background = new Color('#05070e')
  room.traverse((obj) => {
    if (obj instanceof Mesh) {
      const mat = obj.material
      if (mat instanceof MeshBasicMaterial) {
        // Light-box emissive panels inside RoomEnvironment
        const lum = mat.color.r + mat.color.g + mat.color.b
        if (lum > 10) {
          // Brightest overhead/side softboxes -> sleek silver/violet/cyan studio strips
          if (obj.position.y > 4) {
            mat.color.setRGB(3.6, 4.1, 5.4) // crisp cool-silver overhead softbox
          } else if (obj.position.x < -3) {
            mat.color.setRGB(2.6, 1.8, 5.8) // violet left rim reflection
          } else if (obj.position.x > 3) {
            mat.color.setRGB(1.1, 3.8, 5.2) // cyan right fill reflection
          } else {
            mat.color.setRGB(2.4, 2.2, 2.6) // subtle warm-neutral accent
          }
        } else {
          mat.color.multiplyScalar(0.14)
        }
      } else if (mat instanceof MeshStandardMaterial) {
        mat.color.set('#0a0e1b')
        mat.roughness = 0.85
      }
    }
  })
}

function createGlowSprite(tex: CanvasTexture, color: Color, scale: number, opacity = 0): Sprite {
  const mat = new SpriteMaterial({
    map: tex,
    color: color.clone(),
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity,
  })
  const sp = new Sprite(mat)
  sp.scale.set(scale, scale, 1)
  return sp
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return 1 - (1 - t) * (1 - t) * (1 - t)
}

function easeInOutQuad(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

function expDamp(current: number, target: number, lambda: number, dt: number): number {
  return MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt))
}

function lerpEmissive(
  mat: MeshStandardMaterial | undefined,
  targetColor: Color,
  targetIntensity: number,
  rate: number,
  dt: number,
  instant: boolean,
): void {
  if (!mat) return
  if (instant) {
    mat.emissive.copy(targetColor)
    mat.emissiveIntensity = targetIntensity
  } else {
    const k = 1 - Math.exp(-rate * dt)
    mat.emissive.lerp(targetColor, k)
    mat.emissiveIntensity = MathUtils.lerp(mat.emissiveIntensity, targetIntensity, k)
  }
}

function setSpriteGlow(
  sp: Sprite | undefined,
  color: Color,
  targetOpacity: number,
  targetScale: number,
  rate: number,
  dt: number,
  instant: boolean,
): void {
  if (!sp) return
  const mat = sp.material
  if (instant) {
    mat.color.copy(color)
    mat.opacity = targetOpacity
    sp.scale.set(targetScale, targetScale, 1)
  } else {
    const k = 1 - Math.exp(-rate * dt)
    mat.color.lerp(color, k)
    mat.opacity = MathUtils.lerp(mat.opacity, targetOpacity, k)
    const s = MathUtils.lerp(sp.scale.x, targetScale, k)
    sp.scale.set(s, s, 1)
  }
  sp.visible = mat.opacity > 0.01
}

function disposeObjectTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      if (obj.geometry) geometries.add(obj.geometry)
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m)
      } else if (obj.material) {
        materials.add(obj.material)
      }
    } else if (obj instanceof Sprite) {
      materials.add(obj.material)
    }
  })
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
}

const gltfBytesCache = new Map<PlayCircuitId, Promise<ArrayBuffer>>()

function fetchGlbBytes(circuit: PlayCircuitId): Promise<ArrayBuffer> {
  const cached = gltfBytesCache.get(circuit)
  if (cached) return cached
  const p = fetch(REACTIVE_MODELS[circuit]).then((res) => {
    if (!res.ok) throw new Error(`GLB HTTP ${res.status}`)
    return res.arrayBuffer()
  })
  p.catch(() => gltfBytesCache.delete(circuit))
  gltfBytesCache.set(circuit, p)
  return p
}

export function createChip3DStage(opts: Chip3DOptions): Chip3DController | null {
  if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
    return null
  }

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
  } catch (err) {
    opts.onError?.(err)
    return null
  }

  const canvas = renderer.domElement
  canvas.className = 'play-3d-canvas'
  canvas.setAttribute('aria-hidden', 'true')

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x07080f, 1)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const scene = new Scene()
  scene.background = new Color(0x07080f)
  scene.fog = new Fog(0x07080f, 6.2, 11.2)

  // Dark studio environment reflections (PMREM + dark-tuned RoomEnvironment)
  let envRT: WebGLRenderTarget | null = null
  try {
    const pmrem = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    tuneStudioRoom(room)
    envRT = pmrem.fromScene(room, 0.04)
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.65
    room.dispose()
    pmrem.dispose()
  } catch {
    // Continue with direct studio lights if PMREM fails on a software WebGL driver
  }

  // Studio 3-point + warm top accent lighting
  const keyLight = new DirectionalLight(0xe8eeff, 2.2)
  keyLight.position.set(-2.8, 6.4, 4.2)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(512, 512)
  keyLight.shadow.camera.near = 1.0
  keyLight.shadow.camera.far = 16.0
  keyLight.shadow.camera.left = -4.2
  keyLight.shadow.camera.right = 4.2
  keyLight.shadow.camera.top = 4.2
  keyLight.shadow.camera.bottom = -4.2
  keyLight.shadow.bias = -0.0008
  keyLight.shadow.normalBias = 0.015
  keyLight.shadow.radius = 3
  scene.add(keyLight)

  const rimViolet = new DirectionalLight(0x8b6eff, 1.55)
  rimViolet.position.set(-5.4, 3.4, -4.2)
  scene.add(rimViolet)

  const fillCyan = new DirectionalLight(0x38e8ff, 1.15)
  fillCyan.position.set(5.4, 2.9, 3.0)
  scene.add(fillCyan)

  const topWarm = new DirectionalLight(0xffe7c4, 0.6)
  topWarm.position.set(1.4, 7.0, -1.8)
  scene.add(topWarm)

  const hemi = new HemisphereLight(0x283660, 0x07080f, 0.5)
  scene.add(hemi)

  // Shared optical textures & pooled geometries
  const glowTex = makeGlowTexture()
  const ringTex = makeSoftRingTexture()
  const floorAlphaTex = makeFloorAlphaTexture()
  const orbGeo = new SphereGeometry(0.082, 14, 12)
  const ringPlaneGeo = new PlaneGeometry(1, 1)

  // Seamless dark obsidian studio floor (soft contact shadows & colored bounce, dissolved seamlessly by fog)
  const floorGeo = new PlaneGeometry(26, 26)
  const floorMat = new MeshStandardMaterial({
    color: 0x070912,
    roughness: 0.56,
    metalness: 0.22,
    envMapIntensity: 0.22,
    alphaMap: floorAlphaTex,
    transparent: true,
    depthWrite: false,
  })
  const floor = new Mesh(floorGeo, floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.001
  floor.receiveShadow = true
  scene.add(floor)

  // Pooled dynamic PointLights for travelling pulse orbs
  const pulseLights: PointLight[] = []
  for (let i = 0; i < 3; i++) {
    const pl = new PointLight(0x38e8ff, 0, 2.6, 2)
    pl.visible = false
    scene.add(pl)
    pulseLights.push(pl)
  }
  let nextPulseLight = 0

  const fxGroup = new Group()
  scene.add(fxGroup)

  const camera = new PerspectiveCamera(34, 16 / 10, 0.1, 40)
  const camTarget = new Vector3(0, 0.3, 0)
  const camCurrentPos = new Vector3(0.35, 3.05, 4.35)
  const camCurrentTarget = new Vector3(-0.18, 0.42, 0)

  opts.container.appendChild(canvas)

  function updateSize() {
    const w = Math.max(1, opts.container.clientWidth || 560)
    const h = Math.max(1, opts.container.clientHeight || 350)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  updateSize()

  // GLTFLoader with MeshoptDecoder (main-thread WASM, no blob workers)
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)

  const rigCache = new Map<PlayCircuitId, CircuitRig>()
  const pendingLoads = new Map<PlayCircuitId, Promise<CircuitRig>>()
  const activeOrbs: PulseOrb[] = []
  const activeRings: ShockRing[] = []

  let disposed = false
  let reducedMotion = opts.reducedMotion
  let inView = true
  let tabVisible = typeof document === 'undefined' ? true : !document.hidden
  let rafId: number | null = null
  let lastFrameMs = 0
  let clockSec = 0
  let activeCircuit: PlayCircuitId | null = null
  let activeRig: CircuitRig | null = null
  let switchToken = 0

  // State tracking: input reacts immediately, output commits after pulse arrives (real wall-clock time)
  let latestView: ReactiveView | null = null
  let displayedView: ReactiveView | null = null
  let prevView: ReactiveView | null = null
  let pendingCommitAtMs: number | null = null
  let idleShimmerTimer = 1.6

  // Subtle damped desktop pointer parallax
  let pointerTargetX = 0
  let pointerTargetY = 0
  let pointerX = 0
  let pointerY = 0

  function onPointerMove(e: PointerEvent) {
    if (reducedMotion || e.pointerType === 'touch') return
    const rect = opts.container.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
    pointerTargetX = MathUtils.clamp(nx, -1, 1)
    pointerTargetY = MathUtils.clamp(-ny, -1, 1)
  }

  function onPointerLeave() {
    pointerTargetX = 0
    pointerTargetY = 0
  }

  opts.container.addEventListener('pointermove', onPointerMove, { passive: true })
  opts.container.addEventListener('pointerleave', onPointerLeave, { passive: true })

  function clearEffects() {
    for (const orb of activeOrbs) {
      fxGroup.remove(orb.mesh)
      fxGroup.remove(orb.halo)
      ;(orb.mesh.material as Material).dispose()
      orb.halo.material.dispose()
      for (const ts of orb.trail) {
        fxGroup.remove(ts)
        ts.material.dispose()
      }
    }
    activeOrbs.length = 0
    for (const ring of activeRings) {
      fxGroup.remove(ring.mesh)
      ring.mat.dispose()
    }
    activeRings.length = 0
    for (const pl of pulseLights) {
      pl.intensity = 0
      pl.visible = false
    }
  }

  function spawnOrb(points: [number, number, number][], color: Color, duration = 0.45, scale = 1.0) {
    if (reducedMotion || disposed || points.length < 2) return
    const vecs = points.map(([x, y, z]) => new Vector3(x, y, z))
    const segLengths: number[] = []
    let totalLen = 0
    for (let i = 0; i < vecs.length - 1; i++) {
      const d = vecs[i]!.distanceTo(vecs[i + 1]!)
      segLengths.push(d)
      totalLen += d
    }
    if (totalLen <= 0.0001) return

    const coreCol = color.clone().lerp(C_WHITE_CYAN, 0.72)
    const coreMat = new MeshBasicMaterial({ color: coreCol })
    const mesh = new Mesh(orbGeo, coreMat)
    mesh.position.copy(vecs[0]!)
    mesh.scale.setScalar(scale)

    const halo = createGlowSprite(glowTex, color, 0.95 * scale, 1.0)
    halo.position.copy(vecs[0]!)

    const trail: Sprite[] = []
    for (let j = 0; j < 5; j++) {
      const ts = createGlowSprite(glowTex, color, (0.72 - j * 0.11) * scale, 0)
      ts.position.copy(vecs[0]!)
      fxGroup.add(ts)
      trail.push(ts)
    }

    fxGroup.add(mesh)
    fxGroup.add(halo)

    const lightIdx = nextPulseLight
    nextPulseLight = (nextPulseLight + 1) % pulseLights.length

    activeOrbs.push({
      points: vecs,
      segLengths,
      totalLen,
      elapsed: 0,
      duration,
      mesh,
      halo,
      trail,
      color: color.clone(),
      lightIdx,
      baseScale: scale,
    })
  }

  function spawnRing(pos: [number, number, number], color: Color, maxScale = 2.8, duration = 0.52) {
    if (reducedMotion || disposed) return
    const mat = new MeshBasicMaterial({
      map: ringTex,
      color: color.clone(),
      transparent: true,
      opacity: 0.65,
      blending: AdditiveBlending,
      side: DoubleSide,
      depthWrite: false,
    })
    const mesh = new Mesh(ringPlaneGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(pos[0], pos[1], pos[2])
    mesh.scale.setScalar(0.35)
    fxGroup.add(mesh)
    activeRings.push({ mesh, mat, elapsed: 0, duration, maxScale })
  }

  function samplePolyline(orb: PulseOrb, t: number, out: Vector3) {
    const dist = MathUtils.clamp(t, 0, 1) * orb.totalLen
    let acc = 0
    for (let i = 0; i < orb.segLengths.length; i++) {
      const len = orb.segLengths[i]!
      if (dist <= acc + len || i === orb.segLengths.length - 1) {
        const localT = len > 0 ? (dist - acc) / len : 1
        out.lerpVectors(orb.points[i]!, orb.points[i + 1]!, MathUtils.clamp(localT, 0, 1))
        return
      }
      acc += len
    }
  }

  /** Restore luxury PBR metal/ceramic/silicon fidelity after glTF export (no UVs -> zero anisotropy). */
  function normalizeHardwareMaterial(m: MeshStandardMaterial): boolean {
    m.toneMapped = true
    const phys = m instanceof MeshPhysicalMaterial ? m : null
    if (phys) {
      // GLBs omit UVs (`export_texcoords=False`), so anisotropy > 0 produces NaN black faces in WebGL!
      phys.anisotropy = 0
    }

    if (/Titanium$/i.test(m.name)) {
      m.color.set('#2c3550')
      m.metalness = 0.88
      m.roughness = 0.25
      m.envMapIntensity = 1.35
      if (phys) {
        phys.clearcoat = 0.22
        phys.clearcoatRoughness = 0.18
      }
      return false
    }
    if (/Gold$/i.test(m.name)) {
      m.color.set('#e5bc6a')
      m.metalness = 0.96
      m.roughness = 0.18
      m.envMapIntensity = 1.4
      if (phys) {
        phys.clearcoat = 0.15
        phys.clearcoatRoughness = 0.1
      }
      return false
    }
    if (/LimRail$/i.test(m.name)) {
      m.color.set('#c4964c')
      m.metalness = 0.94
      m.roughness = 0.22
      m.envMapIntensity = 1.3
      if (phys) {
        phys.clearcoat = 0.12
        phys.clearcoatRoughness = 0.14
      }
      return false
    }
    if (/^(Mul|Cnt)Silicon$/i.test(m.name)) {
      // Blender procedural ColorRamp wasn't baked into glTF baseColorFactor (defaulted to white)
      m.color.set('#0e1630')
      m.metalness = 0.78
      m.roughness = 0.18
      m.envMapIntensity = 1.1
      if (phys) {
        phys.clearcoat = 0.55
        phys.clearcoatRoughness = 0.1
      }
      return false
    }
    if (/Ceramic|Face|AddSiliconCore/i.test(m.name)) {
      m.color.set('#101526')
      m.metalness = 0.14
      m.roughness = 0.38
      m.envMapIntensity = 0.75
      if (phys) {
        phys.clearcoat = 0.12
        phys.clearcoatRoughness = 0.32
        phys.specularIntensity = 0.45
      }
      return false
    }

    // Emissive crystal / rail / segment / pad / node materials
    m.roughness = Math.min(m.roughness, 0.24)
    m.metalness = 0.18
    m.envMapIntensity = 0.8
    if (phys) {
      phys.clearcoat = 0.18
      phys.clearcoatRoughness = 0.18
    }
    return true
  }

  function buildCircuitRig(circuit: PlayCircuitId, gltfScene: Group): CircuitRig {
    const group = new Group()
    group.name = `Rig_${circuit}`
    group.add(gltfScene)

    const nodes = new Map<string, Object3D>()
    const mats = new Map<string, MeshStandardMaterial>()

    gltfScene.traverse((obj) => {
      if (obj.name) nodes.set(obj.name, obj)
      if (obj instanceof Mesh) {
        const matList = Array.isArray(obj.material) ? obj.material : [obj.material]
        let isEmissiveOnly = false
        for (const m of matList) {
          if (m instanceof MeshStandardMaterial) {
            if (m.name) mats.set(m.name, m)
            if (normalizeHardwareMaterial(m)) isEmissiveOnly = true
          }
        }
        obj.receiveShadow = true
        // Cast shadows from tall structural bodies without acne on thin trims/boards
        const noCast = /Pcb|Board|Base|Wafer|InnerDie|RecessFace|GoldTrim|Pin_|Node_|Rail_|Stream|CoreMerge|Segment_|PipCore/.test(obj.name)
        obj.castShadow = !isEmissiveOnly && !noCast
      }
    })

    const sprites: Record<string, Sprite> = {}
    const lights: Record<string, PointLight> = {}

    if (circuit === 'sevenseg') {
      const displayMod = nodes.get('DisplayModule') ?? gltfScene
      for (let i = 0; i < 7; i++) {
        const seg = nodes.get(`Segment_${i}`)
        const sp = createGlowSprite(glowTex, C_CYAN, 0.64, 0)
        if (seg) {
          sp.position.set(seg.position.x, seg.position.y + 0.06, seg.position.z)
        }
        displayMod.add(sp)
        sprites[`seg_${i}`] = sp
      }
      const dp = nodes.get('SegDPDot')
      const dpSp = createGlowSprite(glowTex, C_VIOLET, 0.34, 0.35)
      if (dp) dpSp.position.set(dp.position.x, dp.position.y + 0.06, dp.position.z)
      displayMod.add(dpSp)
      sprites.dp = dpSp

      for (let k = 0; k < 4; k++) {
        const z = -0.66 + k * 0.44
        const sp = createGlowSprite(glowTex, C_VIOLET, 0.46, 0)
        sp.position.set(-1.92, 0.25, z)
        group.add(sp)
        sprites[`pad_${k}`] = sp
      }

      const faceLight = new PointLight(0x38e8ff, 1.3, 4.4, 2)
      faceLight.position.set(0, 1.35, 0.22)
      displayMod.add(faceLight)
      lights.face = faceLight

      const padLight = new PointLight(0x8b6eff, 0.3, 3.0, 2)
      padLight.position.set(-1.95, 1.15, 0)
      group.add(padLight)
      lights.pads = padLight
    } else if (circuit === 'adder') {
      for (let k = 0; k < 4; k++) {
        const x = -2.3 + k * 0.4
        const spA = createGlowSprite(glowTex, C_VIOLET, 0.5, 0)
        spA.position.set(x, 0.27, -1.38)
        group.add(spA)
        sprites[`padA_${k}`] = spA

        const spB = createGlowSprite(glowTex, C_AMBER, 0.5, 0)
        spB.position.set(x, 0.27, 1.38)
        group.add(spB)
        sprites[`padB_${k}`] = spB
      }

      const coreHalo = createGlowSprite(glowTex, C_CYAN, 1.08, 0.2)
      coreHalo.position.set(0, 0.66, 0)
      group.add(coreHalo)
      sprites.core = coreHalo

      const coreLight = new PointLight(0x38e8ff, 1.15, 4.8, 2)
      coreLight.position.set(0, 1.42, 0)
      group.add(coreLight)
      lights.core = coreLight

      const outLight = new PointLight(0x4ae3a0, 0.4, 3.8, 2)
      outLight.position.set(1.75, 1.05, 0)
      group.add(outLight)
      lights.out = outLight
    } else if (circuit === 'multiplier') {
      for (let k = 0; k < 4; k++) {
        const z = 1.225 - k * 0.35
        const spA = createGlowSprite(glowTex, C_VIOLET_SOFT, 0.46, 0)
        spA.position.set(-2.05, 0.24, z)
        group.add(spA)
        sprites[`padA_${k}`] = spA

        const x = -1.225 + k * 0.35
        const spB = createGlowSprite(glowTex, C_CYAN, 0.46, 0)
        spB.position.set(x, 0.24, 2.05)
        group.add(spB)
        sprites[`padB_${k}`] = spB
      }

      const matrixLight = new PointLight(0x38e8ff, 1.15, 5.4, 2)
      matrixLight.position.set(0, 1.65, 0)
      group.add(matrixLight)
      lights.matrix = matrixLight

      const matrixHalo = createGlowSprite(glowTex, C_CYAN, 1.3, 0.1)
      matrixHalo.position.set(0, 0.48, 0)
      group.add(matrixHalo)
      sprites.matrix = matrixHalo
    } else if (circuit === 'limiter') {
      const pipZs = [0.55, 0, -0.55]
      for (let i = 0; i < 3; i++) {
        const sp = createGlowSprite(glowTex, C_EMERALD, 0.46, 0)
        sp.position.set(0, 1.5, pipZs[i]!)
        group.add(sp)
        sprites[`pip_${i}`] = sp
      }

      const spKnock = createGlowSprite(glowTex, C_CYAN, 0.5, 0)
      spKnock.position.set(-1.25, 0.37, -0.52)
      group.add(spKnock)
      sprites.knock = spKnock

      const spReset = createGlowSprite(glowTex, C_AMBER, 0.5, 0)
      spReset.position.set(-1.25, 0.37, 0.52)
      group.add(spReset)
      sprites.reset = spReset

      const spCapsule = createGlowSprite(glowTex, C_CYAN, 0.85, 0.4)
      spCapsule.position.set(-2.1, 0.36, 0)
      group.add(spCapsule)
      sprites.capsule = spCapsule

      const spGate = createGlowSprite(glowTex, C_CYAN, 0.9, 0.22)
      spGate.position.set(-0.18, 0.64, 0)
      group.add(spGate)
      sprites.gate = spGate

      const gateLight = new PointLight(0x38e8ff, 1.3, 4.4, 2)
      gateLight.position.set(-0.35, 1.15, 0)
      group.add(gateLight)
      lights.gate = gateLight

      const capLight = new PointLight(0x38e8ff, 1.0, 3.2, 2)
      capLight.position.set(-2.1, 0.72, 0)
      group.add(capLight)
      lights.capsule = capLight
    } else if (circuit === 'counter') {
      for (let i = 0; i < 3; i++) {
        const [cx, cy, cz] = COUNTER_CELL_POS[i]!
        const sp = createGlowSprite(glowTex, COUNTER_CELL_COLS[i]!, 0.92, 0)
        sp.position.set(cx, cy + 0.25, cz)
        group.add(sp)
        sprites[`cell_${i}`] = sp
      }

      const hubHalo = createGlowSprite(glowTex, C_WHITE_CYAN, 1.15, 0)
      hubHalo.position.set(0, 0.7, 0)
      group.add(hubHalo)
      sprites.hub = hubHalo

      const cellLight = new PointLight(0x8b6eff, 1.7, 4.4, 2)
      cellLight.position.set(0, 1.22, -1.08)
      group.add(cellLight)
      lights.cell = cellLight

      const blinkLight = new PointLight(0xdffbff, 0, 5.2, 2)
      blinkLight.position.set(0, 1.35, 0)
      group.add(blinkLight)
      lights.blink = blinkLight
    }

    return {
      circuit,
      group,
      nodes,
      mats,
      sprites,
      lights,
      dpFlash: 0,
      mergeFlash: 0,
      mulWaveFlash: 0,
      capsuleAnim: {
        active: false,
        elapsed: 0,
        duration: 0.62,
        blocked: false,
        resetWave: false,
        impactFired: false,
      },
      rotorAngle: 0,
      rotorTarget: 0,
      lastCounterSlot: 0,
      blinkFlash: 0,
    }
  }

  async function loadRig(circuit: PlayCircuitId): Promise<CircuitRig> {
    const cached = rigCache.get(circuit)
    if (cached) return cached
    const existing = pendingLoads.get(circuit)
    if (existing) return existing

    const promise = (async () => {
      if (MeshoptDecoder && MeshoptDecoder.ready) {
        await MeshoptDecoder.ready
      }
      const buf = await fetchGlbBytes(circuit)
      const gltf = await loader.parseAsync(buf, '')
      const rig = buildCircuitRig(circuit, gltf.scene)
      if (disposed) {
        disposeObjectTree(rig.group)
        throw new Error('Stage disposed')
      }
      rigCache.set(circuit, rig)
      return rig
    })()

    pendingLoads.set(circuit, promise)
    try {
      return await promise
    } finally {
      pendingLoads.delete(circuit)
    }
  }

  function triggerSwitchReactions(rig: CircuitRig, prev: ReactiveView | null, next: ReactiveView) {
    if (reducedMotion) return
    const nowMs = performance.now()
    const inputChanged = prev !== null && prev.circuit === next.circuit && prev.inputWord !== next.inputWord
    const beatChanged = prev !== null && prev.circuit === next.circuit && next.beat > prev.beat

    if (next.circuit === 'sevenseg' && inputChanged) {
      const diff = prev!.inputWord ^ next.inputWord
      for (let k = 0; k < 4; k++) {
        if (((diff >> BigInt(k)) & 1n) === 1n) {
          const z = -0.66 + k * 0.44
          const turnedOn = next.inputsA[k]
          spawnOrb(
            [
              [-1.92, 0.23, z],
              [-1.28, 0.22, z],
              [-0.96, 0.29, z * 0.65],
              [-0.42, 0.56, z * 0.35],
            ],
            turnedOn ? C_CYAN : C_VIOLET,
            0.46,
            turnedOn ? 1.25 : 0.95,
          )
        }
      }
      pendingCommitAtMs = nowMs + 360
    } else if (next.circuit === 'adder' && inputChanged) {
      const diff = prev!.inputWord ^ next.inputWord
      for (let k = 0; k < 4; k++) {
        if (((diff >> BigInt(k)) & 1n) === 1n) {
          const x = -2.3 + k * 0.4
          const on = next.inputsA[k]
          spawnOrb(
            [
              [x, 0.25, -1.38],
              [Math.min(-1.65, x + 0.35), 0.25, -0.92],
              [-1.02, 0.26, -0.36],
              [0, 0.59, 0],
            ],
            C_VIOLET_SOFT,
            0.46,
            on ? 1.28 : 0.95,
          )
        }
        if (((diff >> BigInt(16 + k)) & 1n) === 1n) {
          const x = -2.3 + k * 0.4
          const on = next.inputsB[k]
          spawnOrb(
            [
              [x, 0.25, 1.38],
              [Math.min(-1.65, x + 0.35), 0.25, 0.92],
              [-1.02, 0.26, 0.36],
              [0, 0.59, 0],
            ],
            C_AMBER,
            0.46,
            on ? 1.28 : 0.95,
          )
        }
      }
      pendingCommitAtMs = nowMs + 360
    } else if (next.circuit === 'multiplier' && inputChanged) {
      const diff = prev!.inputWord ^ next.inputWord
      for (let k = 0; k < 4; k++) {
        if (((diff >> BigInt(k)) & 1n) === 1n) {
          const z = 1.225 - k * 0.35
          const on = next.inputsA[k]
          spawnOrb(
            [
              [-2.05, 0.23, z],
              [-1.35, 0.33, z],
              [1.35, 0.33, z],
            ],
            C_VIOLET_SOFT,
            0.46,
            on ? 1.25 : 0.95,
          )
        }
        if (((diff >> BigInt(8 + k)) & 1n) === 1n) {
          const x = -1.225 + k * 0.35
          const on = next.inputsB[k]
          spawnOrb(
            [
              [x, 0.23, 2.05],
              [x, 0.36, 1.35],
              [x, 0.36, -1.35],
            ],
            C_CYAN,
            0.46,
            on ? 1.25 : 0.95,
          )
        }
      }
      pendingCommitAtMs = nowMs + 360
    } else if (next.circuit === 'limiter') {
      if (inputChanged) {
        const diff = prev!.inputWord ^ next.inputWord
        if ((diff & 1n) === 1n) {
          spawnOrb(
            [
              [-1.25, 0.35, -0.52],
              [-0.45, 0.42, -0.22],
              [-0.1, 0.55, 0],
            ],
            C_CYAN,
            0.34,
            0.95,
          )
        }
        if ((diff & 2n) === 2n) {
          spawnOrb(
            [
              [-1.25, 0.35, 0.52],
              [-0.45, 0.42, 0.22],
              [-0.1, 0.55, 0],
            ],
            C_AMBER,
            0.34,
            0.95,
          )
        }
      }
      if (beatChanged) {
        const allowed = next.allowed === true
        const wasKnock = next.inputsA[0]
        const wasReset = next.inputsA[1]
        rig.capsuleAnim = {
          active: true,
          elapsed: 0,
          duration: allowed ? 0.62 : 0.7,
          blocked: !allowed,
          resetWave: !wasKnock && wasReset,
          impactFired: false,
        }
        if (wasReset && !allowed) {
          spawnRing([0, 1.48, 0], C_AMBER, 2.2, 0.5)
        }
        pendingCommitAtMs = nowMs + 210
      } else {
        if (next.beat === 0) {
          rig.capsuleAnim.active = false
        }
        displayedView = next
        pendingCommitAtMs = null
      }
    } else if (next.circuit === 'counter') {
      if (beatChanged) {
        const slot = next.memorySlots ?? 0
        let delta = (slot - rig.lastCounterSlot + 3) % 3
        if (delta === 0) delta = 3
        rig.rotorTarget += delta * ((Math.PI * 2) / 3)
        rig.lastCounterSlot = slot

        const [cx, cy, cz] = COUNTER_CELL_POS[slot]!
        spawnOrb(
          [
            [0, 0.56, 0],
            [cx * 0.55, 0.56, cz * 0.55],
            [cx, cy + 0.24, cz],
          ],
          COUNTER_CELL_COLS[slot]!,
          0.36,
          1.0,
        )

        if (next.blinking) {
          rig.blinkFlash = 1.0
          spawnRing([0, 0.74, 0], C_CYAN_BRIGHT, 3.8, 0.6)
        }
      } else if (next.beat === 0) {
        const slot = next.memorySlots ?? 0
        rig.rotorTarget = slot * ((Math.PI * 2) / 3)
        rig.lastCounterSlot = slot
        rig.blinkFlash = 0
      }
      displayedView = next
      pendingCommitAtMs = null
    }
  }

  function onOutputCommitted(rig: CircuitRig, view: ReactiveView) {
    if (reducedMotion) return
    if (view.circuit === 'sevenseg') {
      rig.dpFlash = 1.0
    } else if (view.circuit === 'adder') {
      rig.mergeFlash = 1.0
      const hasOut = view.outputWord !== null && view.outputWord > 0n
      if (hasOut) {
        spawnRing([0, 0.62, 0], C_CYAN, 2.4, 0.48)
        let spawned = 0
        for (let k = 0; k < 5; k++) {
          if (view.outputBits[k]) {
            const z = 0.24 - k * 0.12
            spawnOrb(
              [
                [0, 0.59, 0],
                [0.68, 0.37, z * 0.75],
                [1.02, 0.26, z],
                [2.9, 0.26, z],
              ],
              k % 2 === 0 ? C_CYAN : C_EMERALD,
              0.4 + spawned * 0.04,
              0.92,
            )
            spawned++
          }
        }
        if (spawned === 0) {
          spawnOrb(
            [
              [0, 0.59, 0],
              [0.68, 0.37, 0],
              [1.02, 0.26, 0],
              [2.9, 0.26, 0],
            ],
            C_CYAN,
            0.4,
            0.92,
          )
        }
      }
    } else if (view.circuit === 'multiplier') {
      rig.mulWaveFlash = 1.0
      if (view.outputWord !== null && view.outputWord > 0n) {
        spawnRing([0, 0.42, 0], C_CYAN, 3.2, 0.54)
      }
    }
  }

  function spawnIdleShimmer(view: ReactiveView) {
    if (reducedMotion || activeOrbs.length >= 4) return
    if (view.circuit === 'sevenseg') {
      const litPads = [0, 1, 2, 3].filter((k) => view.inputsA[k])
      const pool = litPads.length > 0 ? litPads : [0, 1, 2, 3]
      const k = pool[Math.floor(clockSec * 1.7) % pool.length]!
      const z = -0.66 + k * 0.44
      spawnOrb(
        [
          [-1.92, 0.23, z],
          [-1.28, 0.22, z],
          [-0.96, 0.29, z * 0.65],
        ],
        litPads.length > 0 ? C_CYAN : C_VIOLET_SOFT,
        0.72,
        litPads.length > 0 ? 0.8 : 0.62,
      )
    } else if (view.circuit === 'adder') {
      const hasA = view.inputsA.some(Boolean)
      const hasB = view.inputsB.some(Boolean)
      const hasOut = view.outputWord !== null && view.outputWord > 0n
      if (hasA) {
        spawnOrb(
          [
            [-2.9, 0.24, -0.92],
            [-1.65, 0.24, -0.92],
            [-1.02, 0.24, -0.36],
            [-0.68, 0.36, -0.32],
          ],
          C_VIOLET_SOFT,
          0.85,
          0.58,
        )
      }
      if (hasB) {
        spawnOrb(
          [
            [-2.9, 0.24, 0.92],
            [-1.65, 0.24, 0.92],
            [-1.02, 0.24, 0.36],
            [-0.68, 0.36, 0.32],
          ],
          C_AMBER,
          0.85,
          0.58,
        )
      }
      if (hasOut) {
        const activeLanes = [0, 1, 2, 3, 4].filter((k) => view.outputBits[k])
        const lane = activeLanes.length > 0 ? activeLanes[Math.floor(clockSec) % activeLanes.length]! : 2
        const z = 0.24 - lane * 0.12
        spawnOrb(
          [
            [0.68, 0.36, z * 0.75],
            [1.02, 0.25, z],
            [2.9, 0.25, z],
          ],
          C_CYAN,
          0.8,
          0.6,
        )
      }
    } else if (view.circuit === 'multiplier') {
      const activeRows = [0, 1, 2, 3].filter((k) => view.inputsA[k])
      const activeCols = [0, 1, 2, 3].filter((k) => view.inputsB[k])
      if (activeRows.length > 0) {
        const k = activeRows[Math.floor(clockSec * 1.3) % activeRows.length]!
        const z = 1.225 - k * 0.35
        spawnOrb(
          [
            [-1.4, 0.32, z],
            [1.4, 0.32, z],
          ],
          C_VIOLET_SOFT,
          0.8,
          0.54,
        )
      } else if (activeCols.length > 0) {
        const k = activeCols[Math.floor(clockSec * 1.3) % activeCols.length]!
        const x = -1.225 + k * 0.35
        spawnOrb(
          [
            [x, 0.35, 1.4],
            [x, 0.35, -1.4],
          ],
          C_CYAN,
          0.8,
          0.54,
        )
      }
    }
  }

  function updateRigVisuals(rig: CircuitRig, inputView: ReactiveView, outView: ReactiveView, rawDt: number, dampDt: number, instant: boolean) {
    const breathe = reducedMotion ? 1.0 : 0.93 + 0.07 * Math.sin(clockSec * 2.2)

    if (rig.circuit === 'sevenseg') {
      let litInputs = 0
      for (let k = 0; k < 4; k++) {
        const on = inputView.inputsA[k] ?? false
        if (on) litInputs++
        lerpEmissive(rig.mats.get(`SegInPadMat_${k}`), on ? C_VIOLET_SOFT : C_DIM_VIOLET, on ? 2.6 * breathe : 0.14, 12, dampDt, instant)
        lerpEmissive(rig.mats.get(`SegInRailMat_${k}`), on ? C_CYAN : C_DIM_RAIL, on ? 2.1 * breathe : 0.12, 10, dampDt, instant)
        setSpriteGlow(rig.sprites[`pad_${k}`], C_VIOLET_SOFT, on ? 0.65 * breathe : 0, on ? 0.5 : 0.24, 12, dampDt, instant)
      }

      let litSegs = 0
      for (let i = 0; i < 7; i++) {
        const on = outView.outputBits[i] ?? false
        if (on) litSegs++
        const intensity = on ? 2.65 * breathe : 0.06
        lerpEmissive(rig.mats.get(`SegMat_${i}`), on ? C_CYAN : C_DIM_SEG, intensity, 12, dampDt, instant)
        setSpriteGlow(rig.sprites[`seg_${i}`], C_CYAN, on ? 0.38 * breathe : 0, on ? 0.66 : 0.32, 12, dampDt, instant)
      }

      rig.dpFlash = instant ? 0 : Math.max(0, rig.dpFlash - rawDt * 2.4)
      const dpBase = reducedMotion ? 1.2 : 1.1 + 0.35 * Math.sin(clockSec * 2.8)
      const dpGlow = dpBase + rig.dpFlash * 2.6
      lerpEmissive(rig.mats.get('SegDP'), C_VIOLET_SOFT, dpGlow, 14, dampDt, instant)
      setSpriteGlow(rig.sprites.dp, C_VIOLET_SOFT, 0.3 + rig.dpFlash * 0.45, 0.32 + rig.dpFlash * 0.24, 14, dampDt, instant)

      const faceLight = rig.lights.face
      if (faceLight) {
        const targetInt = 0.22 + (litSegs / 7) * 2.2 * breathe + rig.dpFlash * 0.5
        faceLight.intensity = instant ? targetInt : expDamp(faceLight.intensity, targetInt, 10, dampDt)
      }
      const padLight = rig.lights.pads
      if (padLight) {
        const targetInt = 0.12 + (litInputs / 4) * 1.1 * breathe
        padLight.intensity = instant ? targetInt : expDamp(padLight.intensity, targetInt, 10, dampDt)
      }
    } else if (rig.circuit === 'adder') {
      let aCount = 0
      let bCount = 0
      for (let k = 0; k < 4; k++) {
        const onA = inputView.inputsA[k] ?? false
        const onB = inputView.inputsB[k] ?? false
        if (onA) aCount++
        if (onB) bCount++
        lerpEmissive(rig.mats.get(`AddPadMat_a_${k}`), onA ? C_VIOLET_SOFT : C_DIM_VIOLET, onA ? 3.8 * breathe : 0.12, 12, dampDt, instant)
        lerpEmissive(rig.mats.get(`AddPadMat_b_${k}`), onB ? C_AMBER : C_DIM_AMBER, onB ? 3.8 * breathe : 0.12, 12, dampDt, instant)
        setSpriteGlow(rig.sprites[`padA_${k}`], C_VIOLET_SOFT, onA ? 0.88 * breathe : 0, onA ? 0.82 : 0.24, 12, dampDt, instant)
        setSpriteGlow(rig.sprites[`padB_${k}`], C_AMBER, onB ? 0.88 * breathe : 0, onB ? 0.82 : 0.24, 12, dampDt, instant)
      }

      const aPower = aCount / 4
      const bPower = bCount / 4
      for (let k = 0; k < 3; k++) {
        const waveA = reducedMotion ? 1 : 0.86 + 0.14 * Math.sin(clockSec * 3.1 - k * 0.7)
        const waveB = reducedMotion ? 1 : 0.86 + 0.14 * Math.sin(clockSec * 3.1 - k * 0.7 + 1.2)
        lerpEmissive(
          rig.mats.get(`StreamA_Mat_${k}`),
          aCount > 0 ? C_VIOLET_SOFT : C_DIM_VIOLET,
          aCount > 0 ? (0.85 + aPower * 1.9) * waveA : 0.18,
          10,
          dampDt,
          instant,
        )
        lerpEmissive(
          rig.mats.get(`StreamB_Mat_${k}`),
          bCount > 0 ? C_AMBER : C_DIM_AMBER,
          bCount > 0 ? (0.85 + bPower * 1.9) * waveB : 0.18,
          10,
          dampDt,
          instant,
        )
      }

      lerpEmissive(rig.mats.get('CoreMergeAMat'), aCount > 0 ? C_VIOLET_SOFT : C_DIM_VIOLET, aCount > 0 ? 1.1 + aPower * 2.1 : 0.22, 10, dampDt, instant)
      lerpEmissive(rig.mats.get('CoreMergeBMat'), bCount > 0 ? C_AMBER : C_DIM_AMBER, bCount > 0 ? 1.1 + bPower * 2.1 : 0.22, 10, dampDt, instant)

      rig.mergeFlash = instant ? 0 : Math.max(0, rig.mergeFlash - rawDt * 2.3)
      const sumVal = outView.outputWord !== null ? Math.min(30, Number(outView.outputWord)) : 0
      const sumNorm = sumVal / 30

      for (let k = 0; k < 5; k++) {
        const bitOn = outView.outputBits[k] ?? false
        const laneCol = k % 2 === 0 ? C_CYAN : C_EMERALD
        const wave = reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(clockSec * 3.4 - k * 0.5)
        const target = bitOn ? (3.5 + sumNorm * 1.2) * wave + rig.mergeFlash * 1.6 : sumVal > 0 ? 0.24 * wave : 0.12
        lerpEmissive(rig.mats.get(`StreamSum_Mat_${k}`), bitOn || sumVal > 0 ? laneCol : C_DIM_RAIL, target, 10, dampDt, instant)
      }

      lerpEmissive(
        rig.mats.get('CoreMergeOutMat'),
        sumVal > 0 ? C_CYAN : C_DIM_RAIL,
        sumVal > 0 ? (1.2 + sumNorm * 2.2) * breathe + rig.mergeFlash * 1.5 : 0.24,
        10,
        dampDt,
        instant,
      )

      setSpriteGlow(
        rig.sprites.core,
        sumVal > 0 ? C_CYAN : aCount > 0 ? C_VIOLET : C_AMBER,
        (0.12 + sumNorm * 0.44) * breathe + rig.mergeFlash * 0.38,
        0.85 + sumNorm * 0.45 + rig.mergeFlash * 0.42,
        10,
        dampDt,
        instant,
      )

      const coreLight = rig.lights.core
      if (coreLight) {
        const targetInt = (0.4 + sumNorm * 2.1 + (aPower + bPower) * 0.4) * breathe + rig.mergeFlash * 1.8
        coreLight.intensity = instant ? targetInt : expDamp(coreLight.intensity, targetInt, 10, dampDt)
        C_TMP.copy(C_CYAN)
        if (sumVal === 0 && aCount > 0 && bCount === 0) C_TMP.copy(C_VIOLET)
        else if (sumVal === 0 && bCount > 0 && aCount === 0) C_TMP.copy(C_AMBER)
        coreLight.color.lerp(C_TMP, instant ? 1 : 1 - Math.exp(-8 * dampDt))
      }
      const outLight = rig.lights.out
      if (outLight) {
        const targetInt = (0.14 + sumNorm * 1.7) * breathe + rig.mergeFlash * 0.9
        outLight.intensity = instant ? targetInt : expDamp(outLight.intensity, targetInt, 10, dampDt)
      }
    } else if (rig.circuit === 'multiplier') {
      for (let k = 0; k < 4; k++) {
        const onA = inputView.inputsA[k] ?? false
        const onB = inputView.inputsB[k] ?? false
        lerpEmissive(rig.mats.get(`MulRowRailMat_${k}`), onA ? C_VIOLET_SOFT : C_DIM_VIOLET, onA ? 2.6 * breathe : 0.16, 11, dampDt, instant)
        lerpEmissive(rig.mats.get(`MulColRailMat_${k}`), onB ? C_CYAN : C_DIM_RAIL, onB ? 2.6 * breathe : 0.16, 11, dampDt, instant)
        setSpriteGlow(rig.sprites[`padA_${k}`], C_VIOLET_SOFT, onA ? 0.65 * breathe : 0, onA ? 0.5 : 0.24, 11, dampDt, instant)
        setSpriteGlow(rig.sprites[`padB_${k}`], C_CYAN, onB ? 0.65 * breathe : 0, onB ? 0.5 : 0.24, 11, dampDt, instant)
      }

      const idleWave = reducedMotion ? 0.18 : 0.22 + 0.14 * Math.sin(clockSec * 1.8)
      lerpEmissive(rig.mats.get('MulRowWave'), C_VIOLET, idleWave, 8, dampDt, instant)
      lerpEmissive(rig.mats.get('MulColWave'), C_CYAN, idleWave, 8, dampDt, instant)

      rig.mulWaveFlash = instant ? 0 : Math.max(0, rig.mulWaveFlash - rawDt * 2.1)
      const prodVal = outView.outputWord !== null ? Number(outView.outputWord) : 0
      const prodNorm = Math.min(1, prodVal / 225)
      const scanPos = (clockSec * 3.8) % 15

      let litDiags = 0
      for (let d = 0; d < 15; d++) {
        const bitOn = (outView.outputBits[d] ?? false) || (d === 14 && (outView.outputBits[15] ?? false))
        if (bitOn) litDiags++

        const mix = d / 14
        if (mix < 0.55) {
          C_TMP.copy(C_VIOLET_SOFT).lerp(C_CYAN, mix / 0.55)
        } else {
          C_TMP.copy(C_CYAN).lerp(C_EMERALD, (mix - 0.55) / 0.45)
        }

        const dist = Math.min(Math.abs(d - scanPos), 15 - Math.abs(d - scanPos))
        const sweep = reducedMotion ? 0 : Math.exp(-((dist / 1.9) ** 2))

        let intensity: number
        if (prodVal > 0) {
          if (bitOn) {
            intensity = (2.45 + 0.85 * sweep) * breathe + rig.mulWaveFlash * 1.3
          } else {
            intensity = 0.14 + 0.32 * sweep * (0.4 + prodNorm * 0.6)
          }
        } else {
          intensity = 0.12 + 0.38 * sweep
        }

        lerpEmissive(rig.mats.get(`MulDiag_${d}`), bitOn || sweep > 0.35 ? C_TMP : C_DIM_RAIL, intensity, 11, dampDt, instant)
      }

      const matrixLight = rig.lights.matrix
      if (matrixLight) {
        const targetInt = (0.38 + (litDiags / 8) * 1.5 + prodNorm * 1.0) * breathe + rig.mulWaveFlash * 1.4
        matrixLight.intensity = instant ? targetInt : expDamp(matrixLight.intensity, targetInt, 10, dampDt)
      }
      setSpriteGlow(
        rig.sprites.matrix,
        C_CYAN,
        (0.06 + prodNorm * 0.28) * breathe + rig.mulWaveFlash * 0.32,
        1.1 + prodNorm * 0.65 + rig.mulWaveFlash * 0.45,
        10,
        dampDt,
        instant,
      )
    } else if (rig.circuit === 'limiter') {
      const knockOn = inputView.inputsA[0] ?? false
      const resetOn = inputView.inputsA[1] ?? false
      const mem = outView.memorySlots ?? 0
      const closed = outView.gateClosed === true

      lerpEmissive(rig.mats.get('LimKnockPadMat'), knockOn ? C_CYAN : C_DIM_RAIL, knockOn ? 2.6 * breathe : 0.14, 12, dampDt, instant)
      lerpEmissive(rig.mats.get('LimResetPadMat'), resetOn ? C_AMBER : C_DIM_AMBER, resetOn ? 2.6 * breathe : 0.14, 12, dampDt, instant)
      setSpriteGlow(rig.sprites.knock, C_CYAN, knockOn ? 0.62 * breathe : 0, knockOn ? 0.52 : 0.24, 12, dampDt, instant)
      setSpriteGlow(rig.sprites.reset, C_AMBER, resetOn ? 0.62 * breathe : 0, resetOn ? 0.52 : 0.24, 12, dampDt, instant)

      const pipCol = closed ? C_RED : C_EMERALD
      for (let i = 0; i < 3; i++) {
        const lit = mem > i
        lerpEmissive(rig.mats.get(`LimPip_${i}`), lit ? pipCol : C_DIM_PIP, lit ? 2.9 * breathe : 0.14, 12, dampDt, instant)
        setSpriteGlow(rig.sprites[`pip_${i}`], pipCol, lit ? 0.62 * breathe : 0, lit ? 0.48 : 0.22, 12, dampDt, instant)
      }

      const bladeF = rig.nodes.get('GateBladeF')
      const bladeB = rig.nodes.get('GateBladeB')
      const targetZ = closed ? 0.0 : 0.44
      if (bladeF && bladeB) {
        if (instant) {
          bladeF.position.z = targetZ
          bladeB.position.z = -targetZ
        } else {
          bladeF.position.z = expDamp(bladeF.position.z, targetZ, 12, dampDt)
          bladeB.position.z = expDamp(bladeB.position.z, -targetZ, 12, dampDt)
        }
      }

      const capsule = rig.nodes.get('SignalCapsule')
      let capX = -2.1
      let capCol = knockOn ? C_CYAN : C_DIM_RAIL
      let capIntensity = knockOn ? 1.9 * breathe : 0.3
      let impactBoost = 0

      if (reducedMotion) {
        rig.capsuleAnim.active = false
        if (outView.beat > 0 && outView.allowed !== null) {
          if (outView.allowed) {
            capX = 1.65
            capCol = C_CYAN
            capIntensity = 3.0
          } else {
            capX = -0.46
            capCol = C_RED
            capIntensity = 3.0
          }
        }
      } else if (rig.capsuleAnim.active) {
        rig.capsuleAnim.elapsed += rawDt
        const p = Math.min(1, rig.capsuleAnim.elapsed / rig.capsuleAnim.duration)
        if (!rig.capsuleAnim.blocked) {
          capX = MathUtils.lerp(-2.4, 2.4, easeInOutQuad(p))
          capCol = C_CYAN_BRIGHT
          capIntensity = 3.6 * (1 - 0.35 * Math.max(0, (p - 0.78) / 0.22))
        } else if (rig.capsuleAnim.resetWave) {
          capX = -2.1
          capCol = C_AMBER
          capIntensity = 2.8 * (1 - p)
        } else {
          if (p < 0.34) {
            const sub = p / 0.34
            capX = MathUtils.lerp(-2.4, -0.35, easeOutCubic(sub))
            C_TMP2.copy(C_CYAN).lerp(C_AMBER, sub * 0.65)
            capCol = C_TMP2
            capIntensity = 3.3
          } else {
            if (!rig.capsuleAnim.impactFired) {
              rig.capsuleAnim.impactFired = true
              spawnRing([-0.32, 0.36, 0], C_RED, 2.3, 0.44)
              spawnRing([-0.32, 0.38, 0], C_AMBER, 1.7, 0.34)
            }
            const sub = (p - 0.34) / 0.66
            if (sub < 0.42) {
              const b = sub / 0.42
              capX = MathUtils.lerp(-0.35, -1.12, easeOutCubic(b))
              impactBoost = 1 - b
            } else {
              const b = (sub - 0.42) / 0.58
              capX = MathUtils.lerp(-1.12, -2.1, easeInOutQuad(b))
            }
            C_TMP2.copy(C_AMBER).lerp(C_RED, Math.min(1, sub * 1.4))
            capCol = C_TMP2
            capIntensity = 3.4 * (1 - sub * 0.45)
          }
        }
        if (p >= 1) {
          rig.capsuleAnim.active = false
        }
      }

      if (capsule) {
        capsule.position.x = instant || rig.capsuleAnim.active ? capX : expDamp(capsule.position.x, capX, 10, dampDt)
        const cx = capsule.position.x
        const spCap = rig.sprites.capsule
        if (spCap) spCap.position.set(cx, 0.36, 0)
        const plCap = rig.lights.capsule
        if (plCap) {
          plCap.position.set(cx, 0.72, 0)
          plCap.color.lerp(capCol, instant ? 1 : 1 - Math.exp(-14 * dampDt))
          const tgt = rig.capsuleAnim.active ? 2.2 : knockOn ? 0.9 * breathe : 0.1
          plCap.intensity = instant ? tgt : expDamp(plCap.intensity, tgt, 12, dampDt)
        }
      }

      lerpEmissive(rig.mats.get('LimPulse'), capCol, capIntensity, 16, dampDt, instant)
      setSpriteGlow(
        rig.sprites.capsule,
        capCol,
        rig.capsuleAnim.active ? 0.78 : knockOn ? 0.38 * breathe : 0.08,
        rig.capsuleAnim.active ? 0.96 : 0.68,
        14,
        dampDt,
        instant,
      )

      const edgeCol = closed ? C_RED : C_CYAN
      const edgeInt = (closed ? 3.5 : 1.9) * breathe + impactBoost * 2.4
      lerpEmissive(rig.mats.get('LimGateEdge'), edgeCol, edgeInt, 12, dampDt, instant)
      setSpriteGlow(rig.sprites.gate, edgeCol, (closed ? 0.52 : 0.2) * breathe + impactBoost * 0.4, closed ? 1.05 : 0.8, 12, dampDt, instant)

      const gateLight = rig.lights.gate
      if (gateLight) {
        gateLight.color.lerp(edgeCol, instant ? 1 : 1 - Math.exp(-10 * dampDt))
        const targetInt = (closed ? 2.3 : 0.95) * breathe + impactBoost * 2.0
        gateLight.intensity = instant ? targetInt : expDamp(gateLight.intensity, targetInt, 12, dampDt)
      }
    } else if (rig.circuit === 'counter') {
      const slot = outView.memorySlots ?? 0
      const rotor = rig.nodes.get('ClockRotor')

      if (instant) {
        rig.rotorAngle = slot * ((Math.PI * 2) / 3)
        rig.rotorTarget = rig.rotorAngle
        rig.lastCounterSlot = slot
      } else {
        rig.rotorAngle = expDamp(rig.rotorAngle, rig.rotorTarget, 10.5, dampDt)
      }
      if (rotor) {
        rotor.rotation.y = rig.rotorAngle
      }

      for (let i = 0; i < 3; i++) {
        const active = slot === i
        const col = COUNTER_CELL_COLS[i]!
        lerpEmissive(rig.mats.get(`CntCell_${i}`), active ? col : C_DIM_RAIL, active ? 3.0 * breathe : 0.16, 11, dampDt, instant)
        setSpriteGlow(rig.sprites[`cell_${i}`], col, active ? 0.68 * breathe : 0, active ? 0.96 : 0.42, 11, dampDt, instant)
      }

      rig.blinkFlash = instant ? (outView.blinking ? 0.7 : 0) : Math.max(0, rig.blinkFlash - rawDt * 1.9)
      const ptrCol = rig.blinkFlash > 0.15 ? C_WHITE_CYAN : C_CYAN
      const ptrInt = (2.4 + rig.blinkFlash * 2.8) * breathe
      lerpEmissive(rig.mats.get('CntPointer'), ptrCol, ptrInt, 14, dampDt, instant)

      setSpriteGlow(
        rig.sprites.hub,
        C_WHITE_CYAN,
        rig.blinkFlash * 0.8 + (outView.blinking ? 0.2 * breathe : 0.06 * breathe),
        0.72 + rig.blinkFlash * 0.95,
        14,
        dampDt,
        instant,
      )

      const cellLight = rig.lights.cell
      if (cellLight) {
        const [tx, , tz] = COUNTER_CELL_POS[slot]!
        const col = COUNTER_CELL_COLS[slot]!
        if (instant) {
          cellLight.position.set(tx, 1.22, tz)
          cellLight.color.copy(col)
          cellLight.intensity = 2.0
        } else {
          cellLight.position.x = expDamp(cellLight.position.x, tx, 10, dampDt)
          cellLight.position.z = expDamp(cellLight.position.z, tz, 10, dampDt)
          cellLight.color.lerp(col, 1 - Math.exp(-10 * dampDt))
          cellLight.intensity = expDamp(cellLight.intensity, 2.1 * breathe, 10, dampDt)
        }
      }

      const blinkLight = rig.lights.blink
      if (blinkLight) {
        const tgt = rig.blinkFlash * 3.4 + (outView.blinking && reducedMotion ? 1.8 : 0)
        blinkLight.intensity = instant ? tgt : expDamp(blinkLight.intensity, tgt, 14, dampDt)
      }
    }
  }

  function updateEffects(rawDt: number) {
    for (const pl of pulseLights) {
      pl.intensity = 0
      pl.visible = false
    }

    const pos = new Vector3()
    for (let i = activeOrbs.length - 1; i >= 0; i--) {
      const orb = activeOrbs[i]!
      orb.elapsed += rawDt
      const p = orb.elapsed / orb.duration
      if (p >= 1) {
        fxGroup.remove(orb.mesh)
        fxGroup.remove(orb.halo)
        ;(orb.mesh.material as Material).dispose()
        orb.halo.material.dispose()
        for (const ts of orb.trail) {
          fxGroup.remove(ts)
          ts.material.dispose()
        }
        activeOrbs.splice(i, 1)
        continue
      }

      const headT = easeInOutQuad(p)
      samplePolyline(orb, headT, pos)
      orb.mesh.position.copy(pos)
      orb.halo.position.copy(pos)

      const env = Math.sin(p * Math.PI)
      const sc = orb.baseScale * (0.72 + 0.48 * env)
      orb.mesh.scale.setScalar(sc)
      orb.halo.scale.setScalar(0.95 * sc)
      orb.halo.material.opacity = Math.min(1, 1.0 * env + 0.15)

      const tailPos = new Vector3()
      for (let j = 0; j < orb.trail.length; j++) {
        const ts = orb.trail[j]!
        const tailT = headT - (j + 1) * 0.055
        if (tailT <= 0) {
          ts.material.opacity = 0
        } else {
          samplePolyline(orb, tailT, tailPos)
          ts.position.copy(tailPos)
          const fade = (1 - (j + 1) / (orb.trail.length + 1)) * env
          ts.scale.setScalar((0.76 - j * 0.1) * sc)
          ts.material.opacity = fade * 0.85
        }
      }

      const pl = pulseLights[orb.lightIdx]
      if (pl) {
        pl.visible = true
        pl.position.set(pos.x, pos.y + 0.32, pos.z)
        pl.color.copy(orb.color)
        pl.intensity = Math.max(pl.intensity, 2.8 * env * orb.baseScale)
      }
    }

    for (let i = activeRings.length - 1; i >= 0; i--) {
      const r = activeRings[i]!
      r.elapsed += rawDt
      const p = r.elapsed / r.duration
      if (p >= 1) {
        fxGroup.remove(r.mesh)
        r.mat.dispose()
        activeRings.splice(i, 1)
        continue
      }
      const ease = easeOutCubic(p)
      r.mesh.scale.setScalar(0.35 + ease * r.maxScale)
      r.mat.opacity = 0.65 * (1 - p) * (1 - p)
    }
  }

  function updateCamera(dampDt: number, instant: boolean) {
    const preset = CAMERA_PRESETS[activeCircuit ?? 'sevenseg']
    if (camera.fov !== preset.fov) {
      camera.fov = preset.fov
      camera.updateProjectionMatrix()
    }

    pointerX = reducedMotion ? 0 : expDamp(pointerX, pointerTargetX, 5, dampDt)
    pointerY = reducedMotion ? 0 : expDamp(pointerY, pointerTargetY, 5, dampDt)

    // Noticeable, tasteful ±8.3° orbital sway around target + subtle vertical breathing
    const orbitAngle = reducedMotion ? 0 : Math.sin(clockSec * 0.85) * 0.145 + pointerX * 0.09
    const elevOffset = reducedMotion ? 0 : Math.sin(clockSec * 0.62) * 0.14 + pointerY * 0.08
    const dx = preset.pos[0] - preset.target[0]
    const dz = preset.pos[2] - preset.target[2]
    const cosA = Math.cos(orbitAngle)
    const sinA = Math.sin(orbitAngle)

    const tx = preset.target[0] + dx * cosA + dz * sinA
    const ty = preset.pos[1] + elevOffset
    const tz = preset.target[2] - dx * sinA + dz * cosA

    if (instant) {
      camCurrentPos.set(tx, ty, tz)
      camCurrentTarget.set(preset.target[0], preset.target[1], preset.target[2])
    } else {
      const k = 1 - Math.exp(-8 * dampDt)
      camCurrentPos.lerp(camTarget.set(tx, ty, tz), k)
      camCurrentTarget.lerp(camTarget.set(preset.target[0], preset.target[1], preset.target[2]), k)
    }

    camera.position.copy(camCurrentPos)
    camera.lookAt(camCurrentTarget)
  }

  function renderOnce(instant = false) {
    if (disposed || !activeRig || !latestView) return
    const outView = displayedView ?? latestView
    updateRigVisuals(activeRig, latestView, outView, 0.016, 0.016, instant)
    updateCamera(0.016, instant)
    renderer.render(scene, camera)
  }

  function tick(nowMs: number) {
    rafId = null
    if (disposed || !inView || !tabVisible || reducedMotion) return

    const rawDt = lastFrameMs > 0 ? Math.min(0.25, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 0.016
    const dampDt = Math.min(0.05, rawDt)
    lastFrameMs = nowMs
    clockSec += rawDt

    if (activeRig && latestView) {
      // Commit delayed output state on real wall-clock schedule once travelling pulse arrives
      if (pendingCommitAtMs !== null && nowMs >= pendingCommitAtMs) {
        displayedView = latestView
        pendingCommitAtMs = null
        onOutputCommitted(activeRig, displayedView)
      }

      idleShimmerTimer -= rawDt
      if (idleShimmerTimer <= 0) {
        idleShimmerTimer = 1.15 + (clockSec % 0.4)
        spawnIdleShimmer(displayedView ?? latestView)
      }

      updateRigVisuals(activeRig, latestView, displayedView ?? latestView, rawDt, dampDt, false)
      updateEffects(rawDt)
      updateCamera(dampDt, false)
      renderer.render(scene, camera)
    }

    rafId = window.requestAnimationFrame(tick)
  }

  function syncLoop() {
    if (disposed) return
    const shouldRun = inView && tabVisible && !reducedMotion && activeRig !== null
    if (shouldRun && rafId === null) {
      lastFrameMs = 0
      rafId = window.requestAnimationFrame(tick)
    } else if (!shouldRun && rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  let io: IntersectionObserver | null = null
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        inView = entry.isIntersecting
        syncLoop()
        if (inView && reducedMotion) renderOnce(true)
      },
      { threshold: 0.01 },
    )
    io.observe(opts.container)
  }

  function onVisibilityChange() {
    tabVisible = !document.hidden
    syncLoop()
    if (tabVisible && reducedMotion) renderOnce(true)
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  let ro: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (disposed) return
      updateSize()
      renderOnce(reducedMotion)
    })
    ro.observe(opts.container)
  }

  let preloadTimer: number | null = null
  let preloaded = false
  function schedulePreload(except: PlayCircuitId) {
    if (preloaded || disposed) return
    preloaded = true
    const rest = (Object.keys(REACTIVE_MODELS) as PlayCircuitId[]).filter((id) => id !== except)
    preloadTimer = window.setTimeout(() => {
      preloadTimer = null
      let chain = Promise.resolve()
      for (const id of rest) {
        chain = chain.then(() => {
          if (disposed || rigCache.has(id)) return
          return loadRig(id).then(() => undefined).catch(() => undefined)
        })
      }
    }, 1600)
  }

  function activateRig(rig: CircuitRig) {
    if (activeRig && activeRig !== rig) {
      scene.remove(activeRig.group)
    }
    activeRig = rig
    scene.add(rig.group)
    if (latestView) {
      displayedView = latestView
      pendingCommitAtMs = null
      if (rig.circuit === 'counter') {
        const slot = latestView.memorySlots ?? 0
        rig.rotorAngle = slot * ((Math.PI * 2) / 3)
        rig.rotorTarget = rig.rotorAngle
        rig.lastCounterSlot = slot
        rig.blinkFlash = 0
      } else if (rig.circuit === 'limiter') {
        rig.capsuleAnim.active = false
      }
    }
    renderOnce(true)
    opts.onReady?.(rig.circuit)
    schedulePreload(rig.circuit)
    syncLoop()
  }

  function mountCircuit(circuit: PlayCircuitId) {
    const token = ++switchToken
    activeCircuit = circuit
    clearEffects()

    const cached = rigCache.get(circuit)
    if (cached) {
      activateRig(cached)
      return
    }

    if (activeRig && activeRig.circuit !== circuit) {
      scene.remove(activeRig.group)
      activeRig = null
    }
    opts.onLoading?.(circuit)

    loadRig(circuit)
      .then((rig) => {
        if (disposed || token !== switchToken) return
        activateRig(rig)
      })
      .catch((err) => {
        if (!disposed && token === switchToken) opts.onError?.(err)
      })
  }

  return {
    setState(view: ReactiveView) {
      if (disposed) return
      const previous = prevView
      prevView = view
      latestView = view

      if (view.circuit !== activeCircuit) {
        displayedView = view
        pendingCommitAtMs = null
        mountCircuit(view.circuit)
        return
      }

      if (!activeRig) {
        displayedView = view
        return
      }

      if (reducedMotion) {
        clearEffects()
        displayedView = view
        pendingCommitAtMs = null
        renderOnce(true)
      } else {
        triggerSwitchReactions(activeRig, previous, view)
        if (pendingCommitAtMs === null) {
          displayedView = view
        }
        syncLoop()
      }
    },

    setReducedMotion(reduced: boolean) {
      if (disposed || reducedMotion === reduced) return
      reducedMotion = reduced
      if (reduced) {
        clearEffects()
        if (latestView) {
          displayedView = latestView
          pendingCommitAtMs = null
        }
        syncLoop()
        renderOnce(true)
      } else {
        syncLoop()
      }
    },

    dispose() {
      if (disposed) return
      disposed = true
      if (preloadTimer !== null) {
        clearTimeout(preloadTimer)
        preloadTimer = null
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      io?.disconnect()
      ro?.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      opts.container.removeEventListener('pointermove', onPointerMove)
      opts.container.removeEventListener('pointerleave', onPointerLeave)

      clearEffects()
      for (const rig of rigCache.values()) {
        scene.remove(rig.group)
        disposeObjectTree(rig.group)
      }
      rigCache.clear()
      pendingLoads.clear()

      floorGeo.dispose()
      floorMat.dispose()
      orbGeo.dispose()
      ringPlaneGeo.dispose()
      glowTex.dispose()
      ringTex.dispose()
      floorAlphaTex.dispose()
      envRT?.dispose()
      renderer.dispose()
      if (canvas.parentNode === opts.container) {
        opts.container.removeChild(canvas)
      }
    },
  }
}
