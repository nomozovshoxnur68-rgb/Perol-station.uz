import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CircleGeometry,
  ConeGeometry,
  CurvePath,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  FrontSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineCurve3,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { levelFromFraction } from '@/features/rezervuar/geometry'
import type { TankShape } from '@/features/rezervuar/types'

/**
 * Zapravkaning 3D modeli (three.js, React'siz) — haqiqiy shoxobchaga o'xshatilgan:
 *   • soyabon (naves): qalin brend hoshiyasi, LED chiziq, kvadrat ustunlar, pastki chiroqlar;
 *   • kolonkalar: orol (yumaloq beton asos, himoya to'siqlari), zanglamas korpus, ikki tomonda
 *     raqamli displey (SUMMA / LITR / NARX), yon tomonlarda to'pponchalar va osilib turgan shlanglar,
 *     tepada brend toji va holat chirog'i; quyilayotganda mashina va displeydagi litr o'sib boradi;
 *   • rezervuarlar: ichidagi yoqilg'i darajasi ko'rinadi (sotuv bilan kamayadi), yer ostidagilari
 *     kesib ko'rsatilgan chuqurda; gaz uchun ballonlar to'plami va kompressor;
 *   • rezervuardan kolonkaga quvurlar (kolonka qaysi rezervuarga ulangan bo'lsa);
 *   • narxlar ustuni (LED raqamlar), do'kon-kassa binosi, daraxtlar, ko'cha chiroqlari, soyalar.
 * Ma'lumot jonli: kolonka holati, narx va rezervuar darajasi bazadan (station_live) keladi.
 */

export type ScenePumpState = 'busy' | 'ready' | 'manual' | 'silent' | 'fault' | 'off'

export interface ScenePump {
  id: string
  name: string
  color: string
  state: ScenePumpState
  /** Ekrandagi ikkinchi qator: yoqilg'i va narx */
  screen: string
  /** Ekrandagi holat so'zi (tanlangan tilda) */
  stateText: string
  /** Qaysi rezervuardan oladi (quvur chiziladi); null — ulanmagan */
  tankId: string | null
  /** Displeydagi narx (1 birlik uchun, so'm) */
  price: number | null
  /** Displeydagi hajm birligi: "m³", "l" */
  unit: string
}
export interface SceneTankItem {
  id: string
  name: string
  color: string
  percent: number | null
  low: number
  cascade: boolean
  /** Rezervuar yer ostida (kesib ko'rsatiladi) */
  under: boolean
  /** Yotiq yoki tik silindr, shar */
  shape: TankShape
  fuelId: string
}
export interface SceneStation {
  pumps: ScenePump[]
  tanks: SceneTankItem[]
  prices: { name: string; price: string; color: string }[]
  title: string
  /** Do'kon peshtoqidagi yozuv (tanlangan tilda) */
  shopSign: string
  /** Displey yozuvlari (tanlangan tilda): SUMMA, LITR, NARX */
  lcd: { amount: string; volume: string; price: string }
}
export interface StationAnchor {
  kind: 'pump' | 'tank'
  id: string
  x: number
  y: number
  behind: boolean
}
export type StationPick = { kind: 'pump' | 'tank'; id: string } | null

/** Holat ranglari (yonida doim matn ham bor — faqat rang bilan ifodalanmaydi) */
export const STATE_COLORS: Record<ScenePumpState, string> = {
  busy: '#2563eb',
  ready: '#16a34a',
  silent: '#d97706',
  fault: '#dc2626',
  manual: '#94a3b8',
  off: '#475569',
}
const BRAND = '#2357e0'
const BRAND_DARK = '#173d9e'
const CAR_COLORS = ['#e2e8f0', '#1e293b', '#b91c1c', '#0f766e', '#a16207', '#334155']
const clamp = MathUtils.clamp
const SPACING = 3.4
const ROW_GAP = 5
const PER_ROW = 4
/** Rezervuarlar maydoni: kolonkalardan chapda */
const TANK_COL = 3.6
const TANK_ROW = 2.9
const CANOPY_H = 5
/** Kameraning boshlang'ich qiyaligi (tepadan biroz ko'proq — rezervuar ichidagi sath ko'rinadi) */
const PITCH = 0.5
/** Yer ostidagi rezervuar chuquri (kesib ko'rsatilgan) */
const PIT = { w: 3.0, d: 1.9, h: 1.9 }

interface PumpLcd {
  context: CanvasRenderingContext2D
  texture: Texture
  name: string
  unit: string
  stateText: string
  color: string
  price: number | null
  /** Displeydagi hajm (quyilayotganda o'sib boradi) */
  liters: number
  /** Bir quyishda qancha quyiladi (keyin displey nolga qaytadi) */
  max: number
  /** Soniyasiga qancha quyiladi */
  rate: number
  tick: number
}

interface Flow {
  curve: { getPointAt: (t: number) => Vector3 }
  drops: InstancedMesh
  speed: number
}

interface PumpParts {
  group: Group
  light: Mesh<SphereGeometry, MeshStandardMaterial>
  hose: Flow | null
  pipe: Flow | null
  state: ScenePumpState
  anchor: Vector3
  lcd: PumpLcd | null
}

/** Rezervuar ichidagi yoqilg'i: kesish tekisligi (sath) va sirt */
interface TankFill {
  plane: Plane
  shape: TankShape
  bottom: number
  height: number
  radius: number
  length: number
  surface: Mesh | null
  current: number
  goal: number
}

interface MeshOptions {
  metal?: number
  rough?: number
  emissive?: string
  glow?: number
  opacity?: number
  double?: boolean
  flat?: boolean
}

function textTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): { texture: Texture; context: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context) draw(context)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return { texture, context }
}

function fitText(context: CanvasRenderingContext2D, text: string, max: number, size: number) {
  let current = size
  context.font = `700 ${current}px Inter, system-ui, sans-serif`
  while (context.measureText(text).width > max && current > 12) {
    current -= 2
    context.font = `700 ${current}px Inter, system-ui, sans-serif`
  }
}

const money = (value: number) => Math.round(value).toLocaleString('ru-RU').replace(/\s/g, ' ')

/** Kolonka displeyi: haqiqiy dispenserdagi kabi uch qator raqam (summa, hajm, narx) */
function drawLcd(lcd: PumpLcd, labels: SceneStation['lcd']): void {
  const context = lcd.context
  const w = context.canvas.width
  context.fillStyle = '#0a0f1a'
  context.fillRect(0, 0, w, context.canvas.height)
  context.fillStyle = '#1e293b'
  context.fillRect(0, 0, w, 64)
  context.fillStyle = '#e2e8f0'
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  fitText(context, lcd.name, w * 0.5, 36)
  context.fillText(lcd.name, 22, 34)
  context.fillStyle = lcd.color
  context.fillRect(w - 214, 13, 196, 40)
  context.fillStyle = '#ffffff'
  context.textAlign = 'center'
  fitText(context, lcd.stateText, 180, 24)
  context.fillText(lcd.stateText, w - 116, 34)
  const rows: [string, string][] = [
    [labels.amount, lcd.price ? money(lcd.liters * lcd.price) : '0'],
    [`${labels.volume}, ${lcd.unit}`, lcd.liters.toFixed(2)],
    [labels.price, lcd.price ? money(lcd.price) : '—'],
  ]
  rows.forEach(([label, value], index) => {
    const y = 110 + index * 72
    context.fillStyle = '#111c2e'
    context.fillRect(16, y - 30, w - 32, 62)
    context.textAlign = 'left'
    context.fillStyle = '#7c8aa0'
    context.font = '700 22px Inter, system-ui, sans-serif'
    context.fillText(label, 30, y)
    context.textAlign = 'right'
    context.fillStyle = index === 2 ? '#facc15' : '#fb923c'
    context.font = '700 46px "Courier New", ui-monospace, monospace'
    context.fillText(value, w - 30, y + 2)
  })
}

/** Yumaloq burchakli to'rtburchak (orol, do'kon asosi) */
function roundedRect(width: number, depth: number, radius: number): Shape {
  const x = -width / 2
  const y = -depth / 2
  const r = Math.min(radius, width / 2, depth / 2)
  const shape = new Shape()
  shape.moveTo(x + r, y)
  shape.lineTo(x + width - r, y)
  shape.absarc(x + width - r, y + r, r, -Math.PI / 2, 0, false)
  shape.lineTo(x + width, y + depth - r)
  shape.absarc(x + width - r, y + depth - r, r, 0, Math.PI / 2, false)
  shape.lineTo(x + r, y + depth)
  shape.absarc(x + r, y + depth - r, r, Math.PI / 2, Math.PI, false)
  shape.lineTo(x, y + r)
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  return shape
}

export class StationScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(36, 1, 0.1, 220)
  private readonly raycaster = new Raycaster()
  private readonly environment: Texture
  private readonly onAnchors: (points: StationAnchor[]) => void
  private readonly reduced: boolean
  private readonly sun: DirectionalLight

  private model = new Group()
  private pumps = new Map<string, PumpParts>()
  private tankAnchors = new Map<string, Vector3>()
  /** Rezervuardan chiqadigan quvur: rezervuardagi nuqta va yerdagi nuqta */
  private tankSpots = new Map<string, { route: Vector3[]; lane: number }>()
  private tankFills = new Map<string, TankFill>()
  /** Qayta qurilganda sath sakramasin: oldingi ko'rsatilgan daraja */
  private levelMemory = new Map<string, number>()
  private materials = new Map<string, MeshStandardMaterial>()
  private layout = { width: 10, depth: 6, left: -12, right: 12, front: 8, back: -6 }
  private center = new Vector3(0, 1.2, 0)
  private signature = ''
  private pumpIds = ''
  private lcdLabels: SceneStation['lcd'] = { amount: 'SUMMA', volume: 'LITR', price: 'NARX' }

  private yaw = -0.55
  private pitch = PITCH
  private distance = 20
  private baseDistance = 20
  /** Butun zapravka egallagan joy (kamera shunga moslanadi) */
  private extent = { width: 20, depth: 16 }
  /** Foydalanuvchi o'zi aylantirgan yoki yaqinlashtirgan */
  private touched = false
  private target = new Vector3(0, 1.2, 0)
  private goal = new Vector3(0, 1.2, 0)
  private focused: string | null = null
  private sway = true
  private frame = 0
  private last = 0
  private time = 0
  private dirty = true
  private visible = true

  constructor(
    canvas: HTMLCanvasElement,
    options: { reduced: boolean; onAnchors: (points: StationAnchor[]) => void },
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.toneMapping = ACESFilmicToneMapping
    // Rezervuar ichidagi yoqilg'i sathi kesish tekisligi bilan ko'rsatiladi
    this.renderer.localClippingEnabled = true
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.reduced = options.reduced
    this.onAnchors = options.onAnchors

    const generator = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.environment = generator.fromScene(room, 0.04).texture
    room.dispose()
    generator.dispose()
    this.scene.environment = this.environment
    this.scene.environmentIntensity = 0.55
    this.sun = new DirectionalLight(0xfff7e8, 1.9)
    this.sun.position.set(10, 18, 8)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.sun, this.sun.target)
    this.scene.add(new HemisphereLight(0xffffff, 0x5b6573, 0.6), this.model)
  }

  // ── Boshqaruv ─────────────────────────────────────────────────────────────

  setStation(station: SceneStation, dark: boolean): void {
    // Faqat rezervuar darajasi o'zgargan bo'lsa — model qayta qurilmaydi, sath silliq tushadi
    const shape = JSON.stringify([
      {
        ...station,
        tanks: station.tanks.map((tank) => ({
          ...tank,
          percent: tank.percent === null ? 'none' : tank.percent < tank.low ? 'low' : 'ok',
        })),
      },
      dark,
    ])
    if (shape === this.signature) {
      for (const tank of station.tanks) {
        const fill = this.tankFills.get(tank.id)
        if (fill) fill.goal = clamp((tank.percent ?? 0) / 100, 0, 1)
      }
      this.dirty = true
      return
    }
    const ids = station.pumps.map((pump) => pump.id).join(',')
    const sameShape = this.signature !== '' && ids === this.pumpIds
    this.signature = shape
    this.pumpIds = ids
    this.lcdLabels = station.lcd
    this.build(station, dark)
    if (!sameShape) this.reset()
    this.dirty = true
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.fov = this.camera.aspect < 1.2 ? 50 : 36
    this.camera.updateProjectionMatrix()
    this.fit()
    this.dirty = true
  }

  /** Kamera masofasi: zapravka ramkaga to'liq sig'adigan eng yaqin joy */
  private fit(): void {
    const half = Math.tan(MathUtils.degToRad(this.camera.fov / 2))
    const byWidth = this.extent.width / 2 / (half * this.camera.aspect)
    const tall = this.extent.depth * Math.sin(PITCH) + 5.6
    const byHeight = tall / 2 / half
    this.baseDistance = clamp(Math.max(byWidth, byHeight) * 1.3, 8, 70)
    if (!this.touched) this.distance = this.baseDistance
  }

  rotate(dx: number, dy: number): void {
    this.sway = false
    this.touched = true
    this.yaw -= dx * 0.007
    this.pitch = clamp(this.pitch + dy * 0.005, 0.08, 1.3)
    this.dirty = true
  }

  zoom(factor: number): void {
    this.touched = true
    this.distance = clamp(this.distance * factor, 4, this.baseDistance * 1.8)
    this.dirty = true
  }

  reset(): void {
    this.yaw = -0.55
    this.pitch = PITCH
    this.distance = this.baseDistance
    this.touched = false
    this.goal.copy(this.center)
    this.focused = null
    this.sway = true
    this.dirty = true
  }

  /** Bitta kolonkaga yaqinlashish (null — butun zapravka) */
  focus(id: string | null): void {
    const parts = id ? this.pumps.get(id) : undefined
    if (!parts) {
      if (this.focused) this.reset()
      return
    }
    this.focused = id
    this.goal.copy(parts.group.position).setY(1.4)
    this.distance = 7.5
    this.pitch = 0.3
    this.sway = false
    this.touched = true
    this.dirty = true
  }

  /** Bosilgan joyda kolonka yoki rezervuar bormi */
  pick(x: number, y: number, width: number, height: number): StationPick {
    const pointer = new Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1)
    this.raycaster.setFromCamera(pointer, this.camera)
    for (const hit of this.raycaster.intersectObject(this.model, true)) {
      let node: Object3D | null = hit.object
      while (node) {
        const pick = node.userData.pick as StationPick | undefined
        if (pick) return pick
        node = node.parent
      }
    }
    return null
  }

  setVisible(visible: boolean): void {
    this.visible = visible
    if (visible) this.start()
    else this.stop()
  }

  start(): void {
    if (this.frame !== 0 || !this.visible) return
    this.last = performance.now()
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const delta = clamp((now - this.last) / 1000, 0, 0.1)
      this.last = now
      this.step(delta)
    }
    this.frame = requestAnimationFrame(loop)
  }

  stop(): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  dispose(): void {
    this.stop()
    this.clear()
    this.environment.dispose()
    this.renderer.dispose()
  }

  // ── Har bir kadr ──────────────────────────────────────────────────────────

  private step(delta: number): void {
    const moving = this.target.distanceTo(this.goal) > 0.01
    const filling = this.animateLevels(delta)
    if (this.reduced && !moving && !this.dirty && !filling) return
    this.dirty = false
    if (!this.reduced) this.time += delta
    this.target.lerp(this.goal, this.reduced ? 1 : 1 - Math.exp(-delta * 4))

    const yaw = this.yaw + (this.sway && !this.reduced ? Math.sin(this.time * 0.12) * 0.22 : 0)
    const flat = Math.cos(this.pitch) * this.distance
    this.camera.position.set(
      this.target.x + Math.sin(yaw) * flat,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(yaw) * flat,
    )
    this.camera.lookAt(this.target)
    this.animatePumps(delta)
    this.renderer.render(this.scene, this.camera)
    this.reportAnchors()
  }

  /** Rezervuar sathi yangi qiymatga silliq yetib boradi (sotuv bo'lsa — pasayadi) */
  private animateLevels(delta: number): boolean {
    let moving = false
    for (const fill of this.tankFills.values()) {
      const gap = fill.goal - fill.current
      if (Math.abs(gap) < 0.0005) {
        if (fill.current !== fill.goal) {
          fill.current = fill.goal
          this.applyLevel(fill)
        }
        continue
      }
      fill.current = this.reduced ? fill.goal : fill.current + gap * (1 - Math.exp(-delta * 1.6))
      this.applyLevel(fill)
      moving = true
    }
    return moving
  }

  private applyLevel(fill: TankFill): void {
    const level = levelFromFraction(fill.shape, fill.current)
    const y = fill.bottom + fill.height * level
    fill.plane.constant = y
    const surface = fill.surface
    if (!surface) return
    surface.position.y = y
    surface.visible = fill.current > 0.004 && fill.current < 0.996
    if (fill.shape === 'horizontal' || fill.shape === 'sphere') {
      const offset = y - (fill.bottom + fill.radius)
      const chord = Math.sqrt(Math.max(fill.radius * fill.radius - offset * offset, 0))
      if (fill.shape === 'horizontal') surface.scale.set(fill.length, Math.max(chord * 2, 0.001), 1)
      else surface.scale.setScalar(Math.max(chord, 0.001))
    }
  }

  private animatePumps(delta: number): void {
    const matrix = new Matrix4()
    const flow = (item: Flow | null) => {
      if (!item) return
      const count = item.drops.count
      for (let index = 0; index < count; index += 1) {
        const t = (index / count + this.time * item.speed) % 1
        matrix.makeTranslation(item.curve.getPointAt(t))
        item.drops.setMatrixAt(index, matrix)
      }
      item.drops.instanceMatrix.needsUpdate = true
    }
    for (const parts of this.pumps.values()) {
      const material = parts.light.material
      const pulse =
        parts.state === 'busy'
          ? 0.6 + 0.4 * Math.sin(this.time * 4)
          : parts.state === 'fault'
            ? Math.sin(this.time * 6) > 0
              ? 1
              : 0.15
            : 0.8
      material.emissiveIntensity = this.reduced ? 0.9 : pulse * 1.6
      flow(parts.hose)
      flow(parts.pipe)
      // Displeydagi hajm va summa quyilayotganda o'sib boradi
      const lcd = parts.lcd
      if (lcd && parts.state === 'busy' && !this.reduced) {
        lcd.liters += delta * lcd.rate
        if (lcd.liters > lcd.max) lcd.liters = 0
        lcd.tick += delta
        if (lcd.tick > 0.12) {
          lcd.tick = 0
          drawLcd(lcd, this.lcdLabels)
          lcd.texture.needsUpdate = true
        }
      }
    }
  }

  private reportAnchors(): void {
    const width = this.renderer.domElement.clientWidth
    const height = this.renderer.domElement.clientHeight
    const points: StationAnchor[] = []
    const project = (kind: 'pump' | 'tank', id: string, world: Vector3) => {
      const point = world.clone().project(this.camera)
      points.push({
        kind,
        id,
        x: ((point.x + 1) / 2) * width,
        y: ((1 - point.y) / 2) * height,
        behind: point.z > 1,
      })
    }
    for (const [id, parts] of this.pumps) project('pump', id, parts.anchor)
    for (const [id, anchor] of this.tankAnchors) project('tank', id, anchor)
    this.onAnchors(points)
  }

  // ── Model ─────────────────────────────────────────────────────────────────

  private clear(): void {
    for (const [id, fill] of this.tankFills) this.levelMemory.set(id, fill.current)
    this.model.traverse((object) => {
      const mesh = object as Mesh
      mesh.geometry?.dispose()
      const materials = mesh.material
        ? Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        : []
      for (const material of materials as Material[]) {
        ;(material as MeshBasicMaterial).map?.dispose()
        material.dispose()
      }
      if (object instanceof InstancedMesh) object.dispose()
    })
    this.scene.remove(this.model)
    this.model = new Group()
    this.scene.add(this.model)
    this.pumps.clear()
    this.tankAnchors.clear()
    this.tankSpots.clear()
    this.tankFills.clear()
    this.materials.clear()
  }

  /** Bir xil rang va xususiyatdagi materiallar bitta (xotira tejaladi) */
  private material(color: string | number, options: MeshOptions = {}): MeshStandardMaterial {
    const key = JSON.stringify([color, options])
    let material = this.materials.get(key)
    if (!material) {
      material = new MeshStandardMaterial({
        color: new Color(color),
        metalness: options.metal ?? 0.1,
        roughness: options.rough ?? 0.6,
        transparent: options.opacity !== undefined,
        opacity: options.opacity ?? 1,
        side: options.double ? DoubleSide : FrontSide,
        flatShading: options.flat ?? false,
      })
      if (options.opacity !== undefined) material.depthWrite = false
      if (options.emissive) {
        material.emissive = new Color(options.emissive)
        material.emissiveIntensity = options.glow ?? 1
      }
      this.materials.set(key, material)
    }
    return material
  }

  private mesh(
    geometry: BufferGeometry,
    color: string | number,
    options: MeshOptions = {},
  ): Mesh<BufferGeometry, MeshStandardMaterial> {
    const item = new Mesh(geometry, this.material(color, options))
    const solid = options.opacity === undefined
    item.castShadow = solid
    item.receiveShadow = solid
    return item
  }

  private put<T extends Object3D>(parent: Object3D, item: T, x: number, y: number, z: number): T {
    item.position.set(x, y, z)
    parent.add(item)
    return item
  }

  /** Yorliq (matnli tekislik) — chiroq ta'sir qilmaydi, doim o'qiladi */
  private sign(
    width: number,
    height: number,
    canvas: [number, number],
    draw: (context: CanvasRenderingContext2D) => void,
    transparent = false,
  ): Mesh {
    const { texture } = textTexture(canvas[0], canvas[1], draw)
    return new Mesh(
      new PlaneGeometry(width, height),
      new MeshBasicMaterial({ map: texture, transparent, toneMapped: false }),
    )
  }

  private build(station: SceneStation, dark: boolean): void {
    this.clear()
    const count = Math.max(station.pumps.length, 1)
    const cols = Math.min(count, PER_ROW)
    const rows = Math.ceil(count / PER_ROW)
    const width = cols * SPACING + 2.6
    const depth = rows * ROW_GAP + 1.4
    const tanks = station.tanks.slice(0, 9)
    const tankCols = Math.max(1, Math.ceil(tanks.length / 3))
    const left = -width / 2 - 3.6 - (tankCols - 1) * TANK_COL - 2.2
    const right = width / 2 + 7.6
    const front = depth / 2 + 4.2
    const back = -depth / 2 - 3.2
    this.layout = { width, depth, left, right, front, back }
    this.center.set((left + right) / 2, 1.2, (front + back) / 2)
    // Chapda rezervuarlar va narx ustuni, o'ngda do'kon-kassa
    this.extent = { width: right - left, depth: front - back }
    this.fit()

    // Soya faqat zapravka maydonida (aniqroq chiqadi)
    const shadow = this.sun.shadow.camera
    const half = Math.max(this.extent.width, this.extent.depth) / 2 + 3
    shadow.left = -half
    shadow.right = half
    shadow.top = half
    shadow.bottom = -half
    shadow.near = 1
    shadow.far = 90
    shadow.updateProjectionMatrix()
    this.sun.target.position.set(this.center.x, 0, this.center.z)
    this.sun.position.set(this.center.x + 12, 24, this.center.z + 10)

    this.buildGround(tanks, dark)
    this.buildCanopy(dark, station.title)
    this.buildTanks(tanks, dark)
    station.pumps.forEach((pump, index) => {
      const row = Math.floor(index / PER_ROW)
      const col = index % PER_ROW
      const inRow = Math.min(count - row * PER_ROW, PER_ROW)
      const x = (col - (inRow - 1) / 2) * SPACING
      const z = (row - (rows - 1) / 2) * ROW_GAP
      this.buildPump(pump, index, new Vector3(x, 0, z), dark)
    })
    this.buildTotem(station, dark)
    this.buildShop(station, dark)
    this.buildSurroundings(dark)
  }

  private tankSpot(index: number): Vector3 {
    const col = Math.floor(index / 3)
    const row = index % 3
    return new Vector3(
      -this.layout.width / 2 - 3.6 - col * TANK_COL,
      0,
      -this.layout.depth / 2 + 0.9 + row * TANK_ROW,
    )
  }

  private buildGround(tanks: SceneTankItem[], dark: boolean): void {
    const { left, right, back, depth } = this.layout
    const x0 = left - 1
    const x1 = right + 1
    const z0 = back - 1
    const z1 = depth / 2 + 2.6
    // Asfalt maydon; yer ostidagi rezervuarlar uchun kesib ochilgan chuqurlar
    const yard = new Shape()
    yard.moveTo(x0, -z1)
    yard.lineTo(x1, -z1)
    yard.lineTo(x1, -z0)
    yard.lineTo(x0, -z0)
    yard.lineTo(x0, -z1)
    tanks.forEach((tank, index) => {
      if (!tank.under || tank.cascade) return
      const spot = this.tankSpot(index)
      const hole = new Path()
      hole.moveTo(spot.x - PIT.w / 2, -(spot.z - PIT.d / 2))
      hole.lineTo(spot.x - PIT.w / 2, -(spot.z + PIT.d / 2))
      hole.lineTo(spot.x + PIT.w / 2, -(spot.z + PIT.d / 2))
      hole.lineTo(spot.x + PIT.w / 2, -(spot.z - PIT.d / 2))
      hole.lineTo(spot.x - PIT.w / 2, -(spot.z - PIT.d / 2))
      yard.holes.push(hole)
    })
    const asphalt = this.mesh(new ShapeGeometry(yard), dark ? '#262b33' : '#6b7280', {
      rough: 0.95,
    })
    asphalt.rotation.x = -Math.PI / 2
    asphalt.castShadow = false
    this.model.add(asphalt)

    // Atrofdagi maysa, piyodalar yo'lagi va ko'cha
    const grass = dark ? '#1f3a2a' : '#7fae6a'
    const wide = x1 - x0 + 30
    const midX = (x0 + x1) / 2
    const strips: [number, number, number, number][] = [
      [midX, (z0 - 12 + z0) / 2, wide, 12],
      [x0 - 7.5, (z0 + z1) / 2, 15, z1 - z0],
      [x1 + 7.5, (z0 + z1) / 2, 15, z1 - z0],
      [midX, z1 + 9.6, wide, 5],
    ]
    for (const [x, z, w, d] of strips) {
      const item = this.mesh(new PlaneGeometry(w, d), grass, { rough: 1 })
      item.rotation.x = -Math.PI / 2
      item.castShadow = false
      this.put(this.model, item, x, -0.005, z)
    }
    const walk = this.mesh(new BoxGeometry(wide, 0.14, 1.5), dark ? '#4b5563' : '#cfd4da', {
      rough: 0.9,
    })
    this.put(this.model, walk, midX, 0.07, z1 + 0.75)
    const road = this.mesh(new PlaneGeometry(wide, 5.6), dark ? '#16191e' : '#3f454d', {
      rough: 0.9,
    })
    road.rotation.x = -Math.PI / 2
    road.castShadow = false
    this.put(this.model, road, midX, 0.002, z1 + 4.3)
    const paint = dark ? '#cbd5e1' : '#f8fafc'
    const dash = new BoxGeometry(1.4, 0.01, 0.14)
    for (let x = x0 - 10; x <= x1 + 10; x += 3) {
      this.put(this.model, this.mesh(dash, paint, { rough: 0.7 }), x, 0.008, z1 + 4.3)
    }
    // Kirish va chiqish joylari — yo'lakdagi sariq chiziqlar
    const entry = new BoxGeometry(3.2, 0.01, 0.12)
    for (const x of [left + 1.5, right - 2.5]) {
      for (const dz of [-0.62, 0.62]) {
        this.put(this.model, this.mesh(entry, '#facc15', { rough: 0.6 }), x, 0.146, z1 + 0.75 + dz)
      }
    }
    // Kolonkalar qatorlari orasidagi oq chiziqlar
    const lane = new BoxGeometry(0.9, 0.01, 0.1)
    const rows = Math.round((depth - 1.4) / ROW_GAP)
    for (let row = 0; row < rows - 1; row += 1) {
      const z = (row + 0.5 - (rows - 1) / 2) * ROW_GAP
      for (let x = -this.layout.width / 2 + 0.4; x < this.layout.width / 2; x += 1.8) {
        this.put(this.model, this.mesh(lane, paint, { rough: 0.7 }), x, 0.006, z)
      }
    }
  }

  private buildCanopy(dark: boolean, title: string): void {
    const { width, depth } = this.layout
    const height = CANOPY_H
    // Ship (pastki yuza) yarim shaffof: tepadan qaraganda kolonkalar ko'rinib turadi
    const ceiling = this.mesh(new BoxGeometry(width, 0.08, depth), dark ? '#e5e7eb' : '#f8fafc', {
      rough: 0.4,
      opacity: 0.4,
    })
    this.put(this.model, ceiling, 0, height - 0.36, 0)
    // Qalin brend hoshiyasi (fasad) va pastidagi LED chiziq
    const fascia: [number, number, number, number][] = [
      [width + 0.16, 0.14, 0, depth / 2],
      [width + 0.16, 0.14, 0, -depth / 2],
      [0.14, depth, width / 2, 0],
      [0.14, depth, -width / 2, 0],
    ]
    for (const [w, d, x, z] of fascia) {
      this.put(
        this.model,
        this.mesh(new BoxGeometry(w, 0.8, d), BRAND, { rough: 0.3, metal: 0.25 }),
        x,
        height,
        z,
      )
      const led = this.mesh(new BoxGeometry(w + 0.02, 0.06, d + 0.02), '#ffffff', {
        emissive: '#e0f2fe',
        glow: dark ? 1.6 : 0.9,
      })
      led.castShadow = false
      this.put(this.model, led, x, height - 0.37, z)
      const top = this.mesh(new BoxGeometry(w + 0.02, 0.07, d + 0.02), BRAND_DARK, { rough: 0.4 })
      this.put(this.model, top, x, height + 0.4, z)
    }
    // Ship ostidagi chiroq panellari (pastga qaragan)
    const lamp = new PlaneGeometry(1.1, 0.45)
    const glow = new MeshBasicMaterial({ color: dark ? '#fef9c3' : '#ffffff', toneMapped: false })
    for (let x = -width / 2 + 1.4; x < width / 2 - 0.8; x += 2.4) {
      for (let z = -depth / 2 + 1.1; z < depth / 2 - 0.6; z += 2.2) {
        const panel = new Mesh(lamp, glow)
        panel.rotation.x = Math.PI / 2
        this.put(this.model, panel, x, height - 0.41, z)
      }
    }
    // Ustunlar: kvadrat, pastki qismi brend rangida, beton poydevorda
    const xs = [-width / 2 + 0.7, width / 2 - 0.7]
    if (width > 9) xs.push(0)
    const column = new BoxGeometry(0.38, height - 0.4, 0.38)
    const clad = new BoxGeometry(0.46, 1.2, 0.46)
    const foot = new CylinderGeometry(0.42, 0.46, 0.18, 20)
    for (const x of xs) {
      for (const z of [-depth / 2 + 0.7, depth / 2 - 0.7]) {
        this.put(this.model, this.mesh(foot, '#9ca3af', { rough: 0.9 }), x, 0.09, z)
        this.put(
          this.model,
          this.mesh(column, '#e2e8f0', { metal: 0.35, rough: 0.3 }),
          x,
          (height - 0.4) / 2,
          z,
        )
        this.put(this.model, this.mesh(clad, BRAND, { rough: 0.35, metal: 0.2 }), x, 0.78, z)
      }
    }
    // Fasaddagi nom (old va orqa tomonda)
    const signWidth = Math.min(width * 0.62, 8.5)
    for (const side of [1, -1]) {
      const plate = this.sign(
        signWidth,
        0.52,
        [1024, 64],
        (context) => {
          context.fillStyle = '#ffffff'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          fitText(context, title.toUpperCase(), 940, 50)
          context.fillText(title.toUpperCase(), 512, 34)
        },
        true,
      )
      if (side < 0) plate.rotation.y = Math.PI
      this.put(this.model, plate, 0, height, side * (depth / 2 + 0.075))
    }
  }

  private buildPump(pump: ScenePump, index: number, at: Vector3, dark: boolean): void {
    const group = new Group()
    group.position.copy(at)
    group.userData.pick = { kind: 'pump', id: pump.id }
    const off = pump.state === 'off'
    const busy = pump.state === 'busy'

    // Orol: yumaloq burchakli beton asos, chetlarida sariq-qora himoya ustunchalari
    const island = this.mesh(
      new ExtrudeGeometry(roundedRect(2.5, 1.25, 0.55), { depth: 0.22, bevelEnabled: false }),
      dark ? '#6b7280' : '#d6dae0',
      { rough: 0.9 },
    )
    island.rotation.x = -Math.PI / 2
    group.add(island)
    const bollard = new CylinderGeometry(0.075, 0.075, 0.95, 14)
    const ring = new CylinderGeometry(0.079, 0.079, 0.12, 14)
    for (const x of [-1.04, 1.04]) {
      this.put(group, this.mesh(bollard, '#facc15', { rough: 0.45 }), x, 0.695, 0)
      for (const y of [0.6, 0.9]) this.put(group, this.mesh(ring, '#111827'), x, y, 0)
    }

    // Korpus: pastki shkaf (nasos), displeyli bosh qism, shlang ustuni va brend toji
    const shell = off ? '#94a3b8' : '#eef2f6'
    this.put(group, this.mesh(new BoxGeometry(1.24, 0.12, 0.68), '#334155'), 0, 0.28, 0)
    this.put(
      group,
      this.mesh(new BoxGeometry(1.12, 0.95, 0.56), shell, { metal: 0.4, rough: 0.32 }),
      0,
      0.815,
      0,
    )
    const louver = new BoxGeometry(0.86, 0.035, 0.012)
    for (const side of [1, -1]) {
      for (let i = 0; i < 5; i += 1) {
        this.put(
          group,
          this.mesh(louver, '#94a3b8', { rough: 0.5 }),
          0,
          0.5 + i * 0.12,
          side * 0.285,
        )
      }
    }
    this.put(
      group,
      this.mesh(new BoxGeometry(1.22, 0.76, 0.62), '#1f2937', { rough: 0.4, metal: 0.25 }),
      0,
      1.67,
      0,
    )
    this.put(
      group,
      this.mesh(new BoxGeometry(0.58, 0.42, 0.46), BRAND, { rough: 0.35, metal: 0.2 }),
      0,
      2.26,
      0,
    )
    this.put(
      group,
      this.mesh(new BoxGeometry(1.28, 0.3, 0.68), '#ffffff', { rough: 0.3 }),
      0,
      2.62,
      0,
    )

    // Displey (ikki tomonda): summa, hajm, narx — quyilayotganda raqamlar o'sadi
    const { texture, context } = textTexture(512, 320, () => undefined)
    const lcd: PumpLcd | null = context
      ? {
          context,
          texture,
          name: pump.name,
          unit: pump.unit,
          stateText: pump.stateText,
          color: STATE_COLORS[pump.state],
          price: pump.price,
          liters: busy ? 6 + ((index * 7.3) % 24) : 0,
          max: 32 + ((index * 11) % 28),
          rate: 0.9 + (index % 3) * 0.25,
          tick: 0,
        }
      : null
    if (lcd) drawLcd(lcd, this.lcdLabels)
    const screen = new MeshBasicMaterial({ map: texture, toneMapped: false })
    for (const side of [1, -1]) {
      const panel = new Mesh(new PlaneGeometry(0.98, 0.61), screen)
      if (side < 0) panel.rotation.y = Math.PI
      this.put(group, panel, 0, 1.67, side * 0.312)
    }
    // Tojdagi yozuv: yoqilg'i va narx (yoqilg'i rangida)
    for (const side of [1, -1]) {
      const crown = this.sign(1.22, 0.24, [512, 100], (draw) => {
        draw.fillStyle = pump.color
        draw.fillRect(0, 0, 512, 100)
        draw.fillStyle = '#ffffff'
        draw.textAlign = 'center'
        draw.textBaseline = 'middle'
        fitText(draw, pump.screen, 480, 46)
        draw.fillText(pump.screen, 256, 52)
      })
      if (side < 0) crown.rotation.y = Math.PI
      this.put(group, crown, 0, 2.62, side * 0.342)
    }

    // Holat chirog'i (tojning ustida)
    const light = new Mesh(
      new SphereGeometry(0.09, 20, 14),
      new MeshStandardMaterial({
        color: STATE_COLORS[pump.state],
        emissive: STATE_COLORS[pump.state],
        emissiveIntensity: 1,
        roughness: 0.3,
      }),
    )
    this.put(group, light, 0, 2.86, 0)

    // To'pponchalar ikki yonda (dastasi yoqilg'i rangida) va osilib turgan shlanglar
    const holster = new BoxGeometry(0.08, 0.34, 0.26)
    const grip = new BoxGeometry(0.07, 0.22, 0.09)
    const spout = new CylinderGeometry(0.018, 0.018, 0.22, 8)
    let hose: Flow | null = null
    for (const side of [1, -1]) {
      const x = side * 0.6
      this.put(group, this.mesh(holster, '#111827'), x, 1.05, 0.06)
      const inCar = busy && side > 0
      if (!inCar) {
        const handle = this.put(
          group,
          this.mesh(grip, pump.color, { rough: 0.5 }),
          x + side * 0.05,
          1.02,
          0.06,
        )
        handle.rotation.z = side * 0.2
        this.put(
          group,
          this.mesh(spout, '#cbd5e1', { metal: 0.8, rough: 0.3 }),
          x + side * 0.03,
          0.88,
          0.06,
        )
      }
      const curve = inCar
        ? new CatmullRomCurve3([
            new Vector3(0.29, 2.3, 0.1),
            new Vector3(0.62, 1.6, 0.5),
            new Vector3(0.2, 0.96, 1.0),
            new Vector3(-0.66, 0.76, 1.13),
          ])
        : new CatmullRomCurve3([
            new Vector3(side * 0.29, 2.32, 0),
            new Vector3(side * 0.74, 1.95, 0.04),
            new Vector3(side * 0.86, 0.72, 0.08),
            new Vector3(side * 0.7, 1.14, 0.06),
          ])
      this.put(
        group,
        this.mesh(new TubeGeometry(curve, 32, 0.022, 8, false), '#111827', { rough: 0.7 }),
        0,
        0,
        0,
      )
      if (inCar) {
        // Mashina orol yonida, to'pponcha bakka tiqilgan; ichida yoqilg'i oqmoqda
        const car = this.buildCar(CAR_COLORS[index % CAR_COLORS.length], dark)
        this.put(group, car, 0, 0, 1.7)
        this.put(group, this.mesh(grip, pump.color, { rough: 0.5 }), -0.66, 0.78, 1.1)
        const drops = new InstancedMesh(
          new SphereGeometry(0.032, 8, 6),
          new MeshBasicMaterial({ color: pump.color, toneMapped: false }),
          10,
        )
        group.add(drops)
        hose = { curve, drops, speed: 0.35 }
      }
    }

    // Rezervuardan kolonkaga quvur (yer sathida belgilangan); quyilayotganda oqim ko'rinadi
    let pipe: Flow | null = null
    const source = pump.tankId ? this.tankSpots.get(pump.tankId) : undefined
    if (source) {
      const laneZ = at.z - 1.0 - source.lane * 0.16
      const exit = source.route[source.route.length - 1] ?? at
      const points = [
        ...source.route,
        new Vector3(exit.x, 0.03, laneZ),
        new Vector3(at.x, 0.03, laneZ),
        new Vector3(at.x, 0.03, at.z - 0.66),
        new Vector3(at.x, 0.3, at.z - 0.3),
      ]
      const path = new CurvePath<Vector3>()
      for (let i = 1; i < points.length; i += 1) {
        const from = points[i - 1]
        const to = points[i]
        if (from && to && from.distanceTo(to) > 0.01) path.add(new LineCurve3(from, to))
      }
      const tube = this.mesh(new TubeGeometry(path, 96, 0.05, 8, false), pump.color, {
        rough: 0.45,
        metal: 0.3,
      })
      tube.castShadow = false
      this.model.add(tube)
      if (busy) {
        const drops = new InstancedMesh(
          new SphereGeometry(0.065, 8, 6),
          new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
          22,
        )
        this.model.add(drops)
        pipe = { curve: path, drops, speed: 0.12 }
      }
    }

    this.model.add(group)
    this.pumps.set(pump.id, {
      group,
      light,
      hose,
      pipe,
      state: pump.state,
      anchor: at.clone().setY(3.2),
      lcd,
    })
  }

  /** Yengil mashina: yon profilidan cho'zilgan kuzov, oynalar, g'ildiraklar, chiroqlar */
  private buildCar(color: string, dark: boolean): Group {
    const car = new Group()
    const profile = (points: [number, number][], width: number) => {
      const shape = new Shape()
      points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
      const geometry = new ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: true,
        bevelSize: 0.04,
        bevelThickness: 0.04,
        bevelSegments: 2,
      })
      geometry.translate(0, 0, -width / 2)
      return geometry
    }
    const body = profile(
      [
        [-1.12, 0.24],
        [1.12, 0.24],
        [1.15, 0.5],
        [0.98, 0.66],
        [-1.02, 0.72],
        [-1.15, 0.52],
      ],
      0.9,
    )
    car.add(this.mesh(body, color, { metal: 0.55, rough: 0.3 }))
    const cabin = profile(
      [
        [0.62, 0.68],
        [0.24, 1.02],
        [-0.56, 1.03],
        [-0.92, 0.71],
      ],
      0.82,
    )
    car.add(this.mesh(cabin, dark ? '#0b1220' : '#1e3a5f', { metal: 0.4, rough: 0.12 }))
    this.put(
      car,
      this.mesh(new BoxGeometry(0.74, 0.05, 0.84), color, { metal: 0.55, rough: 0.3 }),
      -0.16,
      1.06,
      0,
    )
    const wheel = new CylinderGeometry(0.24, 0.24, 0.2, 20)
    const hub = new CylinderGeometry(0.12, 0.12, 0.21, 12)
    for (const x of [-0.7, 0.72]) {
      for (const z of [-0.47, 0.47]) {
        const tyre = this.put(car, this.mesh(wheel, '#0b0f14', { rough: 0.9 }), x, 0.24, z)
        tyre.rotation.x = Math.PI / 2
        const cap = this.put(car, this.mesh(hub, '#cbd5e1', { metal: 0.8, rough: 0.3 }), x, 0.24, z)
        cap.rotation.x = Math.PI / 2
      }
    }
    const lamp = new BoxGeometry(0.04, 0.08, 0.2)
    for (const z of [-0.32, 0.32]) {
      this.put(car, this.mesh(lamp, '#fef9c3', { emissive: '#fef3c7', glow: 0.8 }), 1.17, 0.5, z)
      this.put(car, this.mesh(lamp, '#dc2626', { emissive: '#dc2626', glow: 0.6 }), -1.17, 0.56, z)
    }
    return car
  }

  private buildTanks(tanks: SceneTankItem[], dark: boolean): void {
    tanks.forEach((tank, index) => {
      const spot = this.tankSpot(index)
      const group = new Group()
      group.position.copy(spot)
      group.userData.pick = { kind: 'tank', id: tank.id }
      const known = tank.percent !== null
      const fraction = clamp((tank.percent ?? 0) / 100, 0, 1)
      const start = this.levelMemory.get(tank.id) ?? fraction
      const low = known && (tank.percent ?? 0) < tank.low
      const plane = new Plane(new Vector3(0, -1, 0), 0)
      // Ichidagi yoqilg'i: kesish tekisligidan pastki qismi ko'rinadi (sath = hozirgi hajm)
      const fuel = new MeshStandardMaterial({
        color: new Color(tank.color),
        emissive: new Color(tank.color),
        emissiveIntensity: 0.22,
        roughness: 0.35,
        side: DoubleSide,
        clippingPlanes: [plane],
      })
      fuel.visible = known
      const glass = this.material(dark ? '#cbd5e1' : '#e2e8f0', {
        metal: 0.5,
        rough: 0.25,
        opacity: 0.28,
      })
      const steel = dark ? '#9ca3af' : '#cbd5e1'
      const band = low ? '#dc2626' : steel
      let fill: TankFill
      let anchorY = 2.4
      let route: Vector3[]

      if (tank.cascade) {
        // Gaz ballonlari (kaskad): ramkadagi tik ballonlar, yonida kompressor
        const bottom = 0.25
        const height = 1.7
        this.put(group, this.mesh(new BoxGeometry(2.0, 0.12, 1.2), '#475569'), 0, 0.06, 0)
        const shellGeo = new CylinderGeometry(0.19, 0.19, height, 18, 1, true)
        const capGeo = new SphereGeometry(0.19, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)
        const innerGeo = new CylinderGeometry(0.165, 0.165, height, 18)
        for (let i = 0; i < 8; i += 1) {
          const x = (i % 4) * 0.46 - 0.69
          const z = Math.floor(i / 4) * 0.5 - 0.25
          this.put(group, new Mesh(shellGeo, glass), x, bottom + height / 2, z)
          this.put(group, new Mesh(capGeo, glass), x, bottom + height, z)
          this.put(group, new Mesh(innerGeo, fuel), x, bottom + height / 2, z)
        }
        for (const z of [-0.55, 0.55]) {
          this.put(group, this.mesh(new BoxGeometry(2.0, 0.08, 0.06), band), 0, bottom + 1.2, z)
          this.put(
            group,
            this.mesh(new BoxGeometry(2.0, 0.08, 0.06), '#475569'),
            0,
            bottom + 0.3,
            z,
          )
        }
        const manifold = this.mesh(new CylinderGeometry(0.04, 0.04, 2.0, 10), '#94a3b8', {
          metal: 0.7,
          rough: 0.3,
        })
        manifold.rotation.z = Math.PI / 2
        this.put(group, manifold, 0, bottom + height + 0.22, 0)
        // Kompressor bloki
        this.put(
          group,
          this.mesh(new BoxGeometry(0.9, 1.1, 1.1), '#e2e8f0', { rough: 0.5 }),
          1.55,
          0.55,
          0,
        )
        this.put(group, this.mesh(new BoxGeometry(0.92, 0.12, 1.12), BRAND), 1.55, 0.85, 0)
        this.put(
          group,
          this.mesh(new CylinderGeometry(0.3, 0.3, 0.04, 20), '#1f2937'),
          1.55,
          1.12,
          0,
        )
        fill = {
          plane,
          shape: 'cascade',
          bottom,
          height,
          radius: 0.165,
          length: 0,
          surface: null,
          current: start,
          goal: fraction,
        }
        route = [new Vector3(spot.x + 2.0, 0.3, spot.z), new Vector3(spot.x + 2.2, 0.03, spot.z)]
        anchorY = 2.6
      } else if (tank.shape === 'vertical' || tank.shape === 'sphere' || tank.shape === 'rect') {
        this.put(
          group,
          this.mesh(new BoxGeometry(2.4, 0.08, 2.0), '#9ca3af', { rough: 0.9 }),
          0,
          0.04,
          0,
        )
        const vertical = tank.shape === 'vertical'
        const sphere = tank.shape === 'sphere'
        const radius = sphere ? 0.95 : 0.8
        const height = sphere ? radius * 2 : vertical ? 2.4 : 1.4
        const bottom = 0.5
        for (const [x, z] of [
          [-0.55, -0.55],
          [0.55, -0.55],
          [-0.55, 0.55],
          [0.55, 0.55],
        ] as const) {
          this.put(
            group,
            this.mesh(new CylinderGeometry(0.05, 0.05, bottom + 0.2, 8), '#475569', { metal: 0.6 }),
            x,
            (bottom + 0.2) / 2,
            z,
          )
        }
        let surface: Mesh
        if (sphere) {
          this.put(
            group,
            new Mesh(new SphereGeometry(radius, 32, 20), glass),
            0,
            bottom + radius,
            0,
          )
          this.put(
            group,
            new Mesh(new SphereGeometry(radius * 0.95, 32, 20), fuel),
            0,
            bottom + radius,
            0,
          )
          surface = new Mesh(
            new CircleGeometry(1, 32),
            new MeshBasicMaterial({ color: tank.color, toneMapped: false, side: DoubleSide }),
          )
        } else if (vertical) {
          this.put(
            group,
            new Mesh(new CylinderGeometry(radius, radius, height, 32, 1, true), glass),
            0,
            bottom + height / 2,
            0,
          )
          this.put(
            group,
            this.mesh(new ConeGeometry(radius + 0.03, 0.35, 32), steel, { metal: 0.6, rough: 0.3 }),
            0,
            bottom + height + 0.17,
            0,
          )
          this.put(
            group,
            new Mesh(new CylinderGeometry(radius * 0.95, radius * 0.95, height, 32), fuel),
            0,
            bottom + height / 2,
            0,
          )
          surface = new Mesh(
            new CircleGeometry(radius * 0.95, 32),
            new MeshBasicMaterial({ color: tank.color, toneMapped: false, side: DoubleSide }),
          )
          for (const y of [0.25, 0.5, 0.75]) {
            this.put(
              group,
              this.mesh(
                new CylinderGeometry(radius + 0.02, radius + 0.02, 0.06, 32),
                y === 0.5 ? band : steel,
                { metal: 0.6, rough: 0.3 },
              ),
              0,
              bottom + height * y,
              0,
            )
          }
        } else {
          this.put(
            group,
            new Mesh(new BoxGeometry(2.2, height, 1.5), glass),
            0,
            bottom + height / 2,
            0,
          )
          this.put(
            group,
            new Mesh(new BoxGeometry(2.1, height, 1.4), fuel),
            0,
            bottom + height / 2,
            0,
          )
          surface = new Mesh(
            new PlaneGeometry(2.1, 1.4),
            new MeshBasicMaterial({ color: tank.color, toneMapped: false, side: DoubleSide }),
          )
          this.put(
            group,
            this.mesh(new BoxGeometry(2.24, 0.06, 1.54), band, { metal: 0.5 }),
            0,
            bottom + height / 2,
            0,
          )
        }
        surface.rotation.x = -Math.PI / 2
        surface.visible = known
        group.add(surface)
        fill = {
          plane,
          shape: sphere ? 'sphere' : vertical ? 'vertical' : 'rect',
          bottom: spot.y + bottom,
          height,
          radius: sphere ? radius * 0.95 : radius,
          length: 0,
          surface,
          current: start,
          goal: fraction,
        }
        route = [
          new Vector3(spot.x + 0.9, bottom + 0.05, spot.z),
          new Vector3(spot.x + 1.5, 0.03, spot.z),
        ]
        anchorY = bottom + height + 0.9
      } else {
        // Yotiq silindr; yer ostida bo'lsa — kesib ko'rsatilgan chuqurda
        const under = tank.under
        const radius = 0.7
        const length = 2.4
        const centerY = under ? -1.0 : 1.05
        if (under) this.buildPit(group, dark)
        else {
          this.put(
            group,
            this.mesh(new BoxGeometry(2.9, 0.08, 1.7), '#9ca3af', { rough: 0.9 }),
            0,
            0.04,
            0,
          )
          for (const x of [-0.75, 0.75]) {
            this.put(group, this.mesh(new BoxGeometry(0.2, 0.32, 1.0), '#475569'), x, 0.24, 0)
          }
        }
        const body = new Mesh(new CylinderGeometry(radius, radius, length, 36, 1, true), glass)
        body.rotation.z = Math.PI / 2
        this.put(group, body, 0, centerY, 0)
        const inner = new Mesh(new CylinderGeometry(radius * 0.95, radius * 0.95, length, 36), fuel)
        inner.rotation.z = Math.PI / 2
        this.put(group, inner, 0, centerY, 0)
        for (const side of [1, -1]) {
          const dish = new Mesh(new SphereGeometry(radius, 28, 14), glass)
          dish.scale.set(0.32, 1, 1)
          this.put(group, dish, side * (length / 2), centerY, 0)
          const dishFill = new Mesh(new SphereGeometry(radius * 0.95, 28, 14), fuel)
          dishFill.scale.set(0.3, 1, 1)
          this.put(group, dishFill, side * (length / 2), centerY, 0)
        }
        for (const x of [-0.8, 0, 0.8]) {
          const hoop = this.mesh(
            new CylinderGeometry(radius + 0.02, radius + 0.02, 0.07, 36),
            x === 0 ? band : steel,
            { metal: 0.6, rough: 0.3 },
          )
          hoop.rotation.z = Math.PI / 2
          this.put(group, hoop, x, centerY, 0)
        }
        // Tepadagi lyuk va nafas quvuri
        const top = centerY + radius
        const riser = under ? -top + 0.02 : 0.16
        this.put(
          group,
          this.mesh(new CylinderGeometry(0.24, 0.24, riser, 20), steel, { metal: 0.6, rough: 0.3 }),
          -0.5,
          top + riser / 2,
          0,
        )
        this.put(
          group,
          this.mesh(new CylinderGeometry(0.3, 0.3, 0.04, 24), under ? '#475569' : tank.color, {
            metal: 0.5,
          }),
          -0.5,
          top + riser + 0.02,
          0,
        )
        this.put(
          group,
          this.mesh(new CylinderGeometry(0.03, 0.03, under ? 2.2 - top : 1.0, 8), '#94a3b8', {
            metal: 0.7,
          }),
          0.9,
          under ? (top + 2.2) / 2 : top + 0.5,
          -0.3,
        )
        this.put(
          group,
          this.mesh(new SphereGeometry(0.07, 10, 8), '#64748b'),
          0.9,
          under ? 2.2 : top + 1.0,
          -0.3,
        )
        const surface = new Mesh(
          new PlaneGeometry(1, 1),
          new MeshBasicMaterial({ color: tank.color, toneMapped: false, side: DoubleSide }),
        )
        surface.rotation.x = -Math.PI / 2
        surface.visible = known
        group.add(surface)
        fill = {
          plane,
          shape: 'horizontal',
          bottom: centerY - radius * 0.95,
          height: radius * 1.9,
          radius: radius * 0.95,
          length,
          surface,
          current: start,
          goal: fraction,
        }
        // Yer ostidan: lyukdan yuqoriga, chuqurdan tashqariga; yer ustidan: pastki uchidan
        route = under
          ? [
              new Vector3(spot.x + 0.6, top, spot.z),
              new Vector3(spot.x + 0.6, 0.03, spot.z),
              new Vector3(spot.x + PIT.w / 2 + 0.2, 0.03, spot.z),
            ]
          : [
              new Vector3(spot.x + 1.35, centerY - 0.45, spot.z),
              new Vector3(spot.x + 1.65, 0.03, spot.z),
            ]
        anchorY = under ? 1.0 : 2.5
      }

      this.applyLevel(fill)
      this.tankFills.set(tank.id, fill)
      this.tankSpots.set(tank.id, { route, lane: index })
      this.model.add(group)
      this.tankAnchors.set(tank.id, spot.clone().setY(anchorY))
    })
  }

  /** Yer ostidagi rezervuar chuquri: beton devorlar, qum, sariq chet */
  private buildPit(group: Group, dark: boolean): void {
    const concrete = dark ? '#4b5563' : '#aab1ba'
    this.put(
      group,
      this.mesh(new BoxGeometry(PIT.w, 0.1, PIT.d), dark ? '#5b4b33' : '#d6b98a', { rough: 1 }),
      0,
      -PIT.h,
      0,
    )
    for (const side of [1, -1]) {
      this.put(
        group,
        this.mesh(new BoxGeometry(PIT.w, PIT.h, 0.12), concrete, { rough: 0.95 }),
        0,
        -PIT.h / 2,
        side * (PIT.d / 2 - 0.06),
      )
      this.put(
        group,
        this.mesh(new BoxGeometry(0.12, PIT.h, PIT.d), concrete, { rough: 0.95 }),
        side * (PIT.w / 2 - 0.06),
        -PIT.h / 2,
        0,
      )
      this.put(
        group,
        this.mesh(new BoxGeometry(PIT.w + 0.2, 0.1, 0.14), '#facc15', { rough: 0.5 }),
        0,
        0.05,
        side * (PIT.d / 2 + 0.03),
      )
      this.put(
        group,
        this.mesh(new BoxGeometry(0.14, 0.1, PIT.d + 0.2), '#facc15', { rough: 0.5 }),
        side * (PIT.w / 2 + 0.03),
        0.05,
        0,
      )
    }
  }

  private buildTotem(station: SceneStation, dark: boolean): void {
    const { width, depth } = this.layout
    const group = new Group()
    group.position.set(-width / 2 - 1.8, 0, depth / 2 + 2.0)
    group.rotation.y = 0.3
    this.put(group, this.mesh(new BoxGeometry(1.7, 0.4, 0.7), '#9ca3af', { rough: 0.9 }), 0, 0.2, 0)
    this.put(
      group,
      this.mesh(new BoxGeometry(1.34, 4.6, 0.4), dark ? '#111827' : '#0f172a', { rough: 0.4 }),
      0,
      2.7,
      0,
    )
    this.put(
      group,
      this.mesh(new BoxGeometry(1.42, 1.0, 0.46), BRAND, { rough: 0.35, metal: 0.2 }),
      0,
      5.5,
      0,
    )
    const rows = station.prices.slice(0, 5)
    for (const side of [1, -1]) {
      const head = this.sign(1.3, 0.62, [512, 244], (context) => {
        context.fillStyle = BRAND
        context.fillRect(0, 0, 512, 244)
        context.fillStyle = '#ffffff'
        context.beginPath()
        context.arc(256, 70, 44, 0, Math.PI * 2)
        context.fill()
        context.fillStyle = BRAND
        context.beginPath()
        context.moveTo(256, 40)
        context.quadraticCurveTo(286, 80, 256, 98)
        context.quadraticCurveTo(226, 80, 256, 40)
        context.fill()
        context.fillStyle = '#ffffff'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        fitText(context, station.title, 480, 54)
        context.fillText(station.title, 256, 176)
      })
      if (side < 0) head.rotation.y = Math.PI
      this.put(group, head, 0, 5.5, side * 0.232)
      const board = this.sign(1.14, 2.6, [256, 584], (context) => {
        context.fillStyle = '#0b1220'
        context.fillRect(0, 0, 256, 584)
        rows.forEach((row, index) => {
          const y = 24 + index * 112
          context.fillStyle = '#111c2e'
          context.fillRect(10, y, 236, 98)
          context.fillStyle = row.color
          context.fillRect(10, y, 10, 98)
          context.textAlign = 'left'
          context.textBaseline = 'middle'
          context.fillStyle = '#e2e8f0'
          fitText(context, row.name, 210, 28)
          context.fillText(row.name, 30, y + 26)
          context.fillStyle = '#f87171'
          context.font = '700 38px "Courier New", ui-monospace, monospace'
          const price = row.price.split(' ')[0] ?? row.price
          context.fillText(price, 30, y + 70)
        })
      })
      if (side < 0) board.rotation.y = Math.PI
      this.put(group, board, 0, 3.15, side * 0.202)
    }
    this.model.add(group)
  }

  private buildShop(station: SceneStation, dark: boolean): void {
    const { width, depth } = this.layout
    const group = new Group()
    group.position.set(width / 2 + 4.6, 0, -depth / 2 + 0.4)
    const w = 5.2
    const h = 3.1
    const d = 3.4
    const wall = dark ? '#d1d5db' : '#f1f5f9'
    this.put(
      group,
      this.mesh(new BoxGeometry(w + 0.8, 0.16, d + 1.8), '#b6bcc5', { rough: 0.9 }),
      0,
      0.08,
      0.5,
    )
    this.put(group, this.mesh(new BoxGeometry(w, h, d), wall, { rough: 0.6 }), 0, 0.16 + h / 2, 0)
    this.put(
      group,
      this.mesh(new BoxGeometry(w + 0.14, 0.26, d + 0.14), '#94a3b8', { rough: 0.5 }),
      0,
      0.16 + h + 0.13,
      0,
    )
    // Old tomoni: katta oyna, eshik, peshtoq va yozuv
    const glass = this.mesh(new BoxGeometry(w - 0.7, 2.0, 0.04), '#1e3a8a', {
      metal: 0.5,
      rough: 0.08,
    })
    this.put(group, glass, 0, 1.2, d / 2 + 0.02)
    for (let i = 0; i <= 4; i += 1) {
      this.put(
        group,
        this.mesh(new BoxGeometry(0.05, 2.0, 0.06), '#e2e8f0', { metal: 0.6, rough: 0.3 }),
        -(w - 0.7) / 2 + (i * (w - 0.7)) / 4,
        1.2,
        d / 2 + 0.04,
      )
    }
    this.put(
      group,
      this.mesh(new BoxGeometry(1.0, 2.05, 0.06), '#0f172a', { metal: 0.4, rough: 0.1 }),
      1.15,
      1.2,
      d / 2 + 0.06,
    )
    this.put(
      group,
      this.mesh(new BoxGeometry(w + 0.5, 0.1, 1.3), '#ffffff', { rough: 0.4 }),
      0,
      2.72,
      d / 2 + 0.62,
    )
    for (const x of [-w / 2 - 0.1, w / 2 + 0.1]) {
      this.put(
        group,
        this.mesh(new CylinderGeometry(0.05, 0.05, 2.55, 10), '#cbd5e1', { metal: 0.6 }),
        x,
        1.43,
        d / 2 + 1.2,
      )
    }
    this.put(
      group,
      this.mesh(new BoxGeometry(w + 0.1, 0.5, 0.12), BRAND, { rough: 0.35 }),
      0,
      0.16 + h - 0.22,
      d / 2 + 0.07,
    )
    const plate = this.sign(
      w - 0.4,
      0.42,
      [1024, 84],
      (context) => {
        context.fillStyle = '#ffffff'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        fitText(context, station.shopSign, 960, 60)
        context.fillText(station.shopSign, 512, 44)
      },
      true,
    )
    this.put(group, plate, 0, 0.16 + h - 0.22, d / 2 + 0.135)
    // Yon oyna va tomdagi konditsionerlar
    this.put(
      group,
      this.mesh(new BoxGeometry(0.04, 1.0, 1.6), '#1e3a8a', { metal: 0.5, rough: 0.08 }),
      w / 2 + 0.02,
      1.6,
      0,
    )
    for (const x of [-1.2, 0.6]) {
      this.put(
        group,
        this.mesh(new BoxGeometry(0.8, 0.45, 0.6), '#cbd5e1', { rough: 0.5 }),
        x,
        0.16 + h + 0.48,
        -0.4,
      )
      this.put(
        group,
        this.mesh(new CylinderGeometry(0.2, 0.2, 0.03, 16), '#334155'),
        x,
        0.16 + h + 0.72,
        -0.4,
      )
    }
    // Do'kon oldidagi to'xtash joylari
    const line = new BoxGeometry(0.1, 0.01, 2.0)
    for (let i = 0; i < 4; i += 1) {
      this.put(
        group,
        this.mesh(line, dark ? '#cbd5e1' : '#f8fafc', { rough: 0.7 }),
        -1.8 + i * 1.6,
        0.006,
        d / 2 + 2.8,
      )
    }
    this.model.add(group)
  }

  private buildSurroundings(dark: boolean): void {
    const { left, right, back, depth } = this.layout
    const front = depth / 2 + 2.6
    const trunk = new CylinderGeometry(0.09, 0.13, 1.3, 8)
    const leaves = new SphereGeometry(0.85, 9, 7)
    const green = dark ? '#2f5d3a' : '#4d8b46'
    const trees: [number, number, number][] = [
      [left - 2.2, back + 0.6, 1],
      [left - 2.8, front - 1.6, 0.85],
      [right + 2.1, back + 0.4, 1.1],
      [right + 2.4, front - 1.2, 0.9],
      [(left + right) / 2 - 3.5, back - 2.4, 1],
      [(left + right) / 2 + 2.5, back - 2.6, 0.8],
    ]
    for (const [x, z, size] of trees) {
      this.put(this.model, this.mesh(trunk, '#6b4f36', { rough: 0.9 }), x, 0.65 * size, z)
      const crown = this.put(
        this.model,
        this.mesh(leaves, green, { rough: 0.9, flat: true }),
        x,
        1.75 * size,
        z,
      )
      crown.scale.setScalar(size)
      const top = this.put(
        this.model,
        this.mesh(leaves, green, { rough: 0.9, flat: true }),
        x + 0.2 * size,
        2.45 * size,
        z - 0.1,
      )
      top.scale.setScalar(size * 0.62)
    }
    // Ko'cha chiroqlari (piyodalar yo'lagi bo'ylab)
    const pole = new CylinderGeometry(0.06, 0.08, 4.6, 10)
    const arm = new BoxGeometry(0.06, 0.06, 1.0)
    const head = new BoxGeometry(0.42, 0.1, 0.24)
    for (let x = left + 0.5; x <= right; x += 8) {
      this.put(
        this.model,
        this.mesh(pole, '#64748b', { metal: 0.6, rough: 0.4 }),
        x,
        2.3,
        front + 1.3,
      )
      this.put(
        this.model,
        this.mesh(arm, '#64748b', { metal: 0.6, rough: 0.4 }),
        x,
        4.55,
        front + 0.85,
      )
      this.put(this.model, this.mesh(head, '#334155'), x, 4.5, front + 0.4)
      const bulb = new Mesh(
        new PlaneGeometry(0.36, 0.18),
        new MeshBasicMaterial({ color: dark ? '#fde68a' : '#f8fafc', toneMapped: false }),
      )
      bulb.rotation.x = Math.PI / 2
      this.put(this.model, bulb, x, 4.44, front + 0.4)
    }
  }
}
