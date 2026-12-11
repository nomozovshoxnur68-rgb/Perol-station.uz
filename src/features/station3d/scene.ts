import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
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

/**
 * Zapravkaning 3D modeli (three.js, React'siz): soyabon (naves), kolonkalar orollari,
 * har bir kolonkada ekran, holat chirog'i, shlang va to'pponcha; narxlar ustuni (totem),
 * kassa binosi, rezervuarlar (to'lganlik ko'rsatkichi bilan) va quyilayotgan mashinalar.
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
}
export interface SceneTankItem {
  id: string
  name: string
  color: string
  percent: number | null
  low: number
  cascade: boolean
}
export interface SceneStation {
  pumps: ScenePump[]
  tanks: SceneTankItem[]
  prices: { name: string; price: string; color: string }[]
  title: string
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
const BRAND = '#2563eb'
const CAR_COLORS = ['#e2e8f0', '#1e293b', '#b91c1c', '#0f766e', '#a16207', '#334155']
const clamp = MathUtils.clamp
const SPACING = 3
const ROW_GAP = 4
const PER_ROW = 4

interface PumpParts {
  group: Group
  light: Mesh<SphereGeometry, MeshStandardMaterial>
  drops: InstancedMesh | null
  curve: CatmullRomCurve3 | null
  state: ScenePumpState
  anchor: Vector3
}

function textTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context) draw(context)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function fitText(context: CanvasRenderingContext2D, text: string, max: number, size: number) {
  let current = size
  context.font = `700 ${current}px Inter, system-ui, sans-serif`
  while (context.measureText(text).width > max && current > 12) {
    current -= 2
    context.font = `700 ${current}px Inter, system-ui, sans-serif`
  }
}

export class StationScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(36, 1, 0.1, 200)
  private readonly raycaster = new Raycaster()
  private readonly environment: Texture
  private readonly onAnchors: (points: StationAnchor[]) => void
  private readonly reduced: boolean

  private model = new Group()
  private pumps = new Map<string, PumpParts>()
  private tankAnchors = new Map<string, Vector3>()
  private signature = ''
  private pumpIds = ''

  private yaw = -0.55
  private pitch = 0.36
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
    this.reduced = options.reduced
    this.onAnchors = options.onAnchors

    const generator = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.environment = generator.fromScene(room, 0.04).texture
    room.dispose()
    generator.dispose()
    this.scene.environment = this.environment
    this.scene.environmentIntensity = 0.6
    const sun = new DirectionalLight(0xffffff, 1.6)
    sun.position.set(8, 14, 6)
    this.scene.add(sun, new HemisphereLight(0xffffff, 0x64748b, 0.55), this.model)
  }

  // ── Boshqaruv ─────────────────────────────────────────────────────────────

  setStation(station: SceneStation, dark: boolean): void {
    const signature = JSON.stringify([station, dark])
    if (signature === this.signature) return
    const ids = station.pumps.map((pump) => pump.id).join(',')
    const sameShape = this.signature !== '' && ids === this.pumpIds
    this.signature = signature
    this.pumpIds = ids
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
    const tall = this.extent.depth * Math.sin(0.36) + 4.8
    const byHeight = tall / 2 / half
    this.baseDistance = clamp(Math.max(byWidth, byHeight) * 1.18, 8, 44)
    if (!this.touched) this.distance = this.baseDistance
  }

  rotate(dx: number, dy: number): void {
    this.sway = false
    this.touched = true
    this.yaw -= dx * 0.007
    this.pitch = clamp(this.pitch + dy * 0.005, 0.08, 1.25)
    this.dirty = true
  }

  zoom(factor: number): void {
    this.touched = true
    this.distance = clamp(this.distance * factor, 4, this.baseDistance * 1.8)
    this.dirty = true
  }

  reset(): void {
    this.yaw = -0.55
    this.pitch = 0.36
    this.distance = this.baseDistance
    this.touched = false
    this.goal.set(0, 1.2, 0)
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
    this.goal.copy(parts.group.position).setY(1.1)
    this.distance = 6.5
    this.pitch = 0.32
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
    if (this.reduced && !moving && !this.dirty) return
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
    this.animatePumps()
    this.renderer.render(this.scene, this.camera)
    this.reportAnchors()
  }

  private animatePumps(): void {
    const matrix = new Matrix4()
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
      if (parts.drops && parts.curve) {
        const count = parts.drops.count
        for (let index = 0; index < count; index += 1) {
          const t = (index / count + this.time * 0.35) % 1
          matrix.makeTranslation(parts.curve.getPointAt(t))
          parts.drops.setMatrixAt(index, matrix)
        }
        parts.drops.instanceMatrix.needsUpdate = true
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
  }

  private mesh(
    geometry: BufferGeometry,
    color: string | number,
    options: Partial<{ metal: number; rough: number; emissive: string; opacity: number }> = {},
  ): Mesh<BufferGeometry, MeshStandardMaterial> {
    const material = new MeshStandardMaterial({
      color: new Color(color),
      metalness: options.metal ?? 0.1,
      roughness: options.rough ?? 0.6,
      transparent: options.opacity !== undefined,
      opacity: options.opacity ?? 1,
    })
    if (options.emissive) {
      material.emissive = new Color(options.emissive)
      material.emissiveIntensity = 1
    }
    return new Mesh(geometry, material)
  }

  private build(station: SceneStation, dark: boolean): void {
    this.clear()
    const count = Math.max(station.pumps.length, 1)
    const cols = Math.min(count, PER_ROW)
    const rows = Math.ceil(count / PER_ROW)
    const width = cols * SPACING + 2.4
    const depth = rows * ROW_GAP + 1.6
    // Chapda rezervuarlar va narx ustuni, o'ngda kassa binosi
    this.extent = { width: width + 12, depth: depth + 9 }
    this.fit()

    this.buildGround(width, depth, dark)
    this.buildCanopy(width, depth, dark, station.title)
    station.pumps.forEach((pump, index) => {
      const row = Math.floor(index / PER_ROW)
      const col = index % PER_ROW
      const inRow = Math.min(count - row * PER_ROW, PER_ROW)
      const x = (col - (inRow - 1) / 2) * SPACING
      const z = (row - (rows - 1) / 2) * ROW_GAP
      this.buildPump(pump, index, new Vector3(x, 0, z), dark)
    })
    this.buildTotem(station, width, depth, dark)
    this.buildShop(width, depth, dark)
    this.buildTanks(station.tanks, width, depth, dark)
  }

  private buildGround(width: number, depth: number, dark: boolean): void {
    const ground = this.mesh(
      new PlaneGeometry(width + 26, depth + 22),
      dark ? '#23272e' : '#9aa3ae',
      {
        rough: 0.95,
      },
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.z = 1.5
    this.model.add(ground)
    // Kirish va chiqish yo'lidagi chiziqlar
    const line = new BoxGeometry(1.2, 0.01, 0.12)
    for (let index = -6; index <= 6; index += 1) {
      for (const z of [depth / 2 + 2.4, -depth / 2 - 1.6]) {
        const dash = this.mesh(line, dark ? '#cbd5e1' : '#f8fafc', { rough: 0.8 })
        dash.position.set(index * 2.2, 0.006, z)
        this.model.add(dash)
      }
    }
    // Oyoq yo'lagi (bordyur)
    const curb = this.mesh(new BoxGeometry(width + 26, 0.16, 0.5), dark ? '#4b5563' : '#d1d5db')
    curb.position.set(0, 0.08, depth / 2 + 5)
    this.model.add(curb)
  }

  private buildCanopy(width: number, depth: number, dark: boolean, title: string): void {
    const height = 4.6
    // Tom yarim shaffof: tepadan qaraganda ostidagi kolonkalar ko'rinib turadi
    const roof = this.mesh(new BoxGeometry(width, 0.3, depth), dark ? '#e5e7eb' : '#f8fafc', {
      rough: 0.4,
      opacity: 0.42,
    })
    roof.material.depthWrite = false
    roof.position.y = height
    this.model.add(roof)
    // Chetidagi ko'k hoshiya (brend rangi)
    const edges: [number, number, number, number][] = [
      [width + 0.12, 0.38, 0.12, depth / 2],
      [width + 0.12, 0.38, 0.12, -depth / 2],
    ]
    for (const [w, h, d, z] of edges) {
      const band = this.mesh(new BoxGeometry(w, h, d), BRAND, { rough: 0.35, metal: 0.2 })
      band.position.set(0, height, z)
      this.model.add(band)
    }
    for (const x of [width / 2, -width / 2]) {
      const band = this.mesh(new BoxGeometry(0.12, 0.38, depth), BRAND, { rough: 0.35, metal: 0.2 })
      band.position.set(x, height, 0)
      this.model.add(band)
    }
    // Soyabon ostidagi chiroqlar
    const lamp = new PlaneGeometry(0.9, 0.35)
    for (let x = -width / 2 + 1.2; x < width / 2 - 0.6; x += 2.2) {
      for (let z = -depth / 2 + 1; z < depth / 2 - 0.4; z += 2) {
        const glow = new Mesh(lamp, new MeshBasicMaterial({ color: dark ? '#fef9c3' : '#ffffff' }))
        glow.rotation.x = Math.PI / 2
        glow.position.set(x, height - 0.22, z)
        this.model.add(glow)
      }
    }
    // Ustunlar
    const column = new CylinderGeometry(0.16, 0.16, height, 18)
    for (const x of [-width / 2 + 0.6, width / 2 - 0.6]) {
      for (const z of [-depth / 2 + 0.6, depth / 2 - 0.6]) {
        const pole = this.mesh(column, '#cbd5e1', { metal: 0.6, rough: 0.3 })
        pole.position.set(x, height / 2, z)
        this.model.add(pole)
      }
    }
    // Soyabon chetidagi nom
    const sign = textTexture(1024, 128, (context) => {
      context.fillStyle = BRAND
      context.fillRect(0, 0, 1024, 128)
      context.fillStyle = '#ffffff'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      fitText(context, title, 960, 78)
      context.fillText(title, 512, 68)
    })
    const label = new Mesh(
      new PlaneGeometry(Math.min(width * 0.7, 9), 0.4),
      new MeshBasicMaterial({ map: sign, transparent: true }),
    )
    label.position.set(0, height, depth / 2 + 0.07)
    this.model.add(label)
  }

  private buildPump(pump: ScenePump, index: number, at: Vector3, dark: boolean): void {
    const group = new Group()
    group.position.copy(at)
    group.userData.pick = { kind: 'pump', id: pump.id }

    // Orol (beton asos) va himoya ustunchalari
    const island = this.mesh(new BoxGeometry(1.7, 0.2, 0.9), dark ? '#6b7280' : '#cbd5e1', {
      rough: 0.9,
    })
    island.position.y = 0.1
    group.add(island)
    const bollard = new CylinderGeometry(0.07, 0.07, 0.7, 12)
    for (const x of [-0.75, 0.75]) {
      const post = this.mesh(bollard, '#facc15', { rough: 0.5 })
      post.position.set(x, 0.55, 0)
      group.add(post)
    }

    // Korpus, yuqori qism (yoqilg'i rangi) va ekran
    const off = pump.state === 'off'
    const body = this.mesh(new BoxGeometry(1.0, 1.55, 0.5), off ? '#64748b' : '#f1f5f9', {
      rough: 0.35,
      metal: 0.15,
    })
    body.position.y = 0.2 + 0.775
    const head = this.mesh(new BoxGeometry(1.06, 0.32, 0.56), pump.color, { rough: 0.4 })
    head.position.y = 0.2 + 1.55 + 0.16
    group.add(body, head)

    const screen = textTexture(512, 320, (context) => {
      context.fillStyle = '#0b1220'
      context.fillRect(0, 0, 512, 320)
      context.fillStyle = '#e2e8f0'
      context.textAlign = 'center'
      fitText(context, pump.name, 460, 72)
      context.fillText(pump.name, 256, 96)
      context.fillStyle = '#93c5fd'
      fitText(context, pump.screen, 470, 44)
      context.fillText(pump.screen, 256, 176)
      context.fillStyle = STATE_COLORS[pump.state]
      context.fillRect(40, 228, 432, 56)
      context.fillStyle = '#ffffff'
      fitText(context, pump.stateText, 400, 36)
      context.fillText(pump.stateText, 256, 268)
    })
    for (const side of [1, -1]) {
      const panel = new Mesh(new PlaneGeometry(0.72, 0.45), new MeshBasicMaterial({ map: screen }))
      panel.position.set(0, 0.2 + 1.18, side * 0.252)
      if (side < 0) panel.rotation.y = Math.PI
      group.add(panel)
    }

    // Holat chirog'i
    const light = this.mesh(new SphereGeometry(0.09, 20, 14), STATE_COLORS[pump.state], {
      emissive: STATE_COLORS[pump.state],
      rough: 0.3,
    }) as Mesh<SphereGeometry, MeshStandardMaterial>
    light.position.y = 0.2 + 1.55 + 0.32 + 0.09
    group.add(light)

    // To'pponcha va shlang (yonida)
    const holster = this.mesh(new BoxGeometry(0.1, 0.32, 0.16), '#1f2937')
    holster.position.set(0.56, 0.95, 0.1)
    group.add(holster)

    const busy = pump.state === 'busy'
    let curve: CatmullRomCurve3 | null = null
    let drops: InstancedMesh | null = null
    if (busy) {
      // Mashina orol yonida, shlang mashinaning bakiga ulangan
      const car = this.buildCar(CAR_COLORS[index % CAR_COLORS.length], dark)
      car.position.set(0, 0, 1.35)
      group.add(car)
      curve = new CatmullRomCurve3([
        new Vector3(0.56, 1.05, 0.15),
        new Vector3(0.75, 0.55, 0.55),
        new Vector3(0.85, 0.7, 0.95),
        new Vector3(0.9, 0.62, 1.05),
      ])
      drops = new InstancedMesh(
        new SphereGeometry(0.035, 8, 6),
        new MeshBasicMaterial({ color: pump.color }),
        10,
      )
      group.add(drops)
    } else {
      curve = new CatmullRomCurve3([
        new Vector3(0.56, 1.05, 0.15),
        new Vector3(0.62, 0.45, 0.3),
        new Vector3(0.6, 0.85, 0.12),
      ])
    }
    const hose = this.mesh(new TubeGeometry(curve, 24, 0.028, 8, false), '#111827', { rough: 0.7 })
    group.add(hose)

    this.model.add(group)
    this.pumps.set(pump.id, {
      group,
      light,
      drops,
      curve: busy ? curve : null,
      state: pump.state,
      anchor: at.clone().setY(2.75),
    })
  }

  private buildCar(color: string, dark: boolean): Group {
    const car = new Group()
    const body = this.mesh(new BoxGeometry(1.9, 0.5, 0.9), color, { metal: 0.5, rough: 0.35 })
    body.position.y = 0.45
    const cabin = this.mesh(new BoxGeometry(1.05, 0.42, 0.82), dark ? '#0f172a' : '#1e3a5f', {
      metal: 0.3,
      rough: 0.15,
      opacity: 0.9,
    })
    cabin.position.set(-0.1, 0.9, 0)
    car.add(body, cabin)
    const wheel = new CylinderGeometry(0.2, 0.2, 0.16, 18)
    for (const x of [-0.6, 0.6]) {
      for (const z of [-0.42, 0.42]) {
        const tyre = this.mesh(wheel, '#0b0f14', { rough: 0.9 })
        tyre.rotation.x = Math.PI / 2
        tyre.position.set(x, 0.2, z)
        car.add(tyre)
      }
    }
    return car
  }

  private buildTotem(station: SceneStation, width: number, depth: number, dark: boolean): void {
    const group = new Group()
    group.position.set(-width / 2 - 2.2, 0, depth / 2 + 3.2)
    const height = 3.4
    const post = this.mesh(new BoxGeometry(1.1, height, 0.3), dark ? '#1f2937' : '#0f172a', {
      rough: 0.4,
    })
    post.position.y = height / 2
    group.add(post)
    const rows = station.prices.slice(0, 5)
    const board = textTexture(256, 512, (context) => {
      context.fillStyle = '#0f172a'
      context.fillRect(0, 0, 256, 512)
      context.fillStyle = BRAND
      context.fillRect(0, 0, 256, 86)
      context.fillStyle = '#ffffff'
      context.textAlign = 'center'
      fitText(context, station.title, 230, 40)
      context.fillText(station.title, 128, 58)
      rows.forEach((row, index) => {
        const y = 120 + index * 78
        context.fillStyle = row.color
        context.fillRect(14, y, 8, 56)
        context.textAlign = 'left'
        context.fillStyle = '#e2e8f0'
        fitText(context, row.name, 200, 26)
        context.fillText(row.name, 32, y + 22)
        context.fillStyle = '#facc15'
        fitText(context, row.price, 210, 30)
        context.fillText(row.price, 32, y + 54)
      })
    })
    const panel = new Mesh(new PlaneGeometry(0.98, 1.96), new MeshBasicMaterial({ map: board }))
    panel.position.set(0, height - 1.15, 0.152)
    group.add(panel)
    this.model.add(group)
  }

  private buildShop(width: number, depth: number, dark: boolean): void {
    const group = new Group()
    group.position.set(width / 2 + 3.4, 0, -depth / 2 - 1.2)
    const walls = this.mesh(new BoxGeometry(3.6, 2.6, 2.8), dark ? '#d1d5db' : '#f1f5f9', {
      rough: 0.6,
    })
    walls.position.y = 1.3
    const glass = this.mesh(new BoxGeometry(2.6, 1.5, 0.05), '#1e3a8a', {
      metal: 0.4,
      rough: 0.1,
      opacity: 0.85,
    })
    glass.position.set(0, 1.15, 1.42)
    const roof = this.mesh(new BoxGeometry(3.9, 0.22, 3.1), BRAND, { rough: 0.4 })
    roof.position.y = 2.7
    group.add(walls, glass, roof)
    this.model.add(group)
  }

  private buildTanks(tanks: SceneTankItem[], width: number, depth: number, dark: boolean): void {
    tanks.slice(0, 6).forEach((tank, index) => {
      const group = new Group()
      group.userData.pick = { kind: 'tank', id: tank.id }
      // Chap tomonda, ustun bo'lib (4 tadan ko'p bo'lsa — ikkinchi ustun)
      group.position.set(
        -width / 2 - 3.4 - Math.floor(index / 4) * 3,
        0,
        -depth / 2 + 0.6 + (index % 4) * 2.1,
      )
      const steel = dark ? '#9ca3af' : '#cbd5e1'
      if (tank.cascade) {
        // Gaz ballonlari (kaskad): tik turgan ballonlar to'plami
        const bottle = new CylinderGeometry(0.22, 0.22, 1.8, 16)
        for (let i = 0; i < 6; i += 1) {
          const item = this.mesh(bottle, steel, { metal: 0.7, rough: 0.3 })
          item.position.set((i % 3) * 0.5 - 0.5, 0.95, Math.floor(i / 3) * 0.5 - 0.25)
          group.add(item)
        }
        const frame = this.mesh(new BoxGeometry(1.6, 0.1, 1.1), '#475569')
        frame.position.y = 0.05
        group.add(frame)
      } else {
        const body = this.mesh(new CylinderGeometry(0.62, 0.62, 2, 28), steel, {
          metal: 0.6,
          rough: 0.35,
        })
        body.rotation.z = Math.PI / 2
        body.position.y = 0.9
        const stripe = this.mesh(new CylinderGeometry(0.635, 0.635, 0.18, 28), tank.color, {
          rough: 0.4,
        })
        stripe.rotation.z = Math.PI / 2
        stripe.position.y = 0.9
        group.add(body, stripe)
        for (const x of [-0.6, 0.6]) {
          const saddle = this.mesh(new BoxGeometry(0.16, 0.4, 0.9), '#475569')
          saddle.position.set(x, 0.2, 0)
          group.add(saddle)
        }
      }
      // To'lganlik ustuni: fon va yoqilg'i rangidagi qism (raqami yorliqda yozilgan)
      const percent = clamp((tank.percent ?? 0) / 100, 0, 1)
      const back = this.mesh(new BoxGeometry(0.14, 1.6, 0.14), dark ? '#374151' : '#e5e7eb')
      back.position.set(1.15, 0.8, 0)
      group.add(back)
      if (percent > 0) {
        const fill = this.mesh(new BoxGeometry(0.16, 1.6 * percent, 0.16), tank.color, {
          emissive: tank.color,
        })
        ;(fill.material as MeshStandardMaterial).emissiveIntensity = 0.25
        fill.position.set(1.15, (1.6 * percent) / 2, 0)
        group.add(fill)
      }
      this.model.add(group)
      this.tankAnchors.set(tank.id, group.position.clone().setY(2.3))
    })
  }
}
