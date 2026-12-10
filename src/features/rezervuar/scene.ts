import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  BufferGeometry,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { TankShape } from './types'

/**
 * Rezervuarning 3D modeli (three.js). React'siz: Tank3D.tsx uni canvas ustida ishga tushiradi.
 *
 * Model o'lchov bilan bir xil: suyuqlik balandligi — haqiqiy daraja (hajmdan emas, balandlikdan),
 * manometr strelkasi — haqiqiy bosim, quvurdagi nuqtalar — sarf yoki quyilayotgan yoqilg'i.
 */

export type AnchorKey = 'volume' | 'pressure' | 'temperature' | 'water' | 'flow'

export interface SceneTank {
  shape: TankShape
  underground: boolean
  /** Uzunligi yoki eni balandligiga nisbatan (null — odatiy) */
  lengthRatio: number | null
  widthRatio: number | null
  cylinders: number
  /** Daraja, suv va chegaralar — balandlik ulushi, 0..1 */
  level: number
  water: number
  min: number
  max: number
  /** Bosim / eng katta bosim, 0..1.1; null — bosim o'lchanmaydi */
  pressure: number | null
  pressureMin: number
  color: string
  flow: 'in' | 'out' | null
}

export type AnchorPoint = { key: AnchorKey; x: number; y: number; behind: boolean }

const STEEL = 0xb9c4d1
const WATER = 0x2f7fe0
const clamp = MathUtils.clamp

interface Parts {
  /** Suyuqlik tubi va tepasi (dunyo koordinatasida) */
  bottom: number
  top: number
  /** Berilgan balandlikdagi sirt o'lchami: [x, z] (yarim o'lchamlar) */
  surfaceAt: (level: number) => [number, number]
  round: boolean
  anchors: Partial<Record<AnchorKey, Vector3>>
  probe: boolean
  radius: number
}

export class TankScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(32, 1, 0.1, 60)
  private readonly levelPlane = new Plane(new Vector3(0, -1, 0), 0)
  private readonly waterPlane = new Plane(new Vector3(0, -1, 0), 0)
  private readonly onAnchors: (points: AnchorPoint[]) => void
  private readonly reduced: boolean
  private readonly environment: Texture

  private model = new Group()
  private parts: Parts | null = null
  private surface: Mesh<BufferGeometry, MeshStandardMaterial> | null = null
  private waterSurface: Mesh | null = null
  private float: Mesh | null = null
  private stream: Mesh | null = null
  private dial: { group: Group; needle: Group } | null = null
  private drops: { mesh: InstancedMesh; curve: CatmullRomCurve3 } | null = null
  private signature = ''

  private tank: SceneTank | null = null
  private shown = { level: 0, water: 0, pressure: 0 }
  private yaw = 0.55
  private pitch = 0.24
  private distance = 9
  private sway = true
  private frame = 0
  private last = 0
  private time = 0
  private dirty = true
  private visible = true

  constructor(
    canvas: HTMLCanvasElement,
    options: { reduced: boolean; onAnchors: (points: AnchorPoint[]) => void },
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.localClippingEnabled = true
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.reduced = options.reduced
    this.onAnchors = options.onAnchors

    const generator = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.environment = generator.fromScene(room, 0.04).texture
    room.dispose()
    generator.dispose()
    this.scene.environment = this.environment
    this.scene.environmentIntensity = 0.75
    const sun = new DirectionalLight(0xffffff, 1.5)
    sun.position.set(4, 7, 5)
    this.scene.add(sun, new HemisphereLight(0xffffff, 0x94a3b8, 0.5), this.model)
  }

  // ── Boshqaruv ─────────────────────────────────────────────────────────────

  setTank(tank: SceneTank, dark: boolean): void {
    const signature = JSON.stringify([
      tank.shape,
      tank.underground,
      tank.lengthRatio,
      tank.widthRatio,
      tank.cylinders,
      tank.min,
      tank.max,
      tank.pressure === null,
      tank.pressureMin,
      tank.color,
      tank.flow,
      dark,
    ])
    this.tank = tank
    if (signature !== this.signature) {
      const first = this.signature === ''
      this.signature = signature
      this.build(tank, dark)
      // Birinchi ochilishda idish bo'shdan to'lib chiqadi; boshqa rezervuarga o'tganda — darhol
      if (!first || this.reduced) {
        this.shown = { level: tank.level, water: tank.water, pressure: tank.pressure ?? 0 }
      }
    }
    this.dirty = true
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // Tor ekranda (telefon) model sig'ishi uchun kamera uzoqroq turadi
    this.camera.fov = this.camera.aspect < 1.25 ? 42 : 32
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  rotate(dx: number, dy: number): void {
    this.sway = false
    this.yaw -= dx * 0.008
    this.pitch = clamp(this.pitch + dy * 0.006, -0.12, 1.3)
    this.dirty = true
  }

  zoom(factor: number): void {
    this.distance = clamp(this.distance * factor, 5.5, 14)
    this.dirty = true
  }

  reset(): void {
    this.yaw = 0.55
    this.pitch = 0.24
    this.distance = 9
    this.sway = true
    this.dirty = true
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
      // Kadr vaqti start() dagi vaqtdan oldinroq bo'lishi mumkin — orqaga yurmaymiz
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
    const { tank, parts } = this
    if (!tank || !parts) return
    const ease = this.reduced ? 1 : 1 - Math.exp(-delta * 3.2)
    const before = { ...this.shown }
    this.shown.level += (tank.level - this.shown.level) * ease
    this.shown.water += (tank.water - this.shown.water) * ease
    this.shown.pressure += ((tank.pressure ?? 0) - this.shown.pressure) * ease
    const moving =
      Math.abs(before.level - this.shown.level) > 1e-4 ||
      Math.abs(before.pressure - this.shown.pressure) > 1e-4
    // Harakat o'chirilgan bo'lsa, faqat biror narsa o'zgarganda chizamiz
    if (this.reduced && !moving && !this.dirty) return
    this.dirty = false
    if (!this.reduced) this.time += delta

    this.moveCamera()
    this.moveLiquid(tank, parts)
    this.moveDial()
    this.moveDrops()
    this.renderer.render(this.scene, this.camera)
    this.reportAnchors(parts)
  }

  private moveCamera(): void {
    const yaw = this.yaw + (this.sway && !this.reduced ? Math.sin(this.time * 0.35) * 0.28 : 0)
    const flat = Math.cos(this.pitch) * this.distance
    this.camera.position.set(
      Math.sin(yaw) * flat,
      Math.sin(this.pitch) * this.distance + 0.15,
      Math.cos(yaw) * flat,
    )
    this.camera.lookAt(0, 0.05, 0)
  }

  private moveLiquid(tank: SceneTank, parts: Parts): void {
    const height = parts.top - parts.bottom
    const y = parts.bottom + clamp(this.shown.level, 0, 1) * height
    this.levelPlane.constant = y
    // Bir necha millimetr suv ko'rinmay qolmasin: eng kami — balandlikning 2 foizi
    const water = this.shown.water > 0 ? Math.max(this.shown.water, 0.02) : 0
    const waterY = parts.bottom + water * height
    this.waterPlane.constant = waterY

    if (this.surface) {
      const [sx, sz] = parts.surfaceAt(clamp(this.shown.level, 0.002, 0.998))
      this.surface.visible = this.shown.level > 0.004
      this.surface.position.y = y
      this.surface.scale.set(sx, 1, sz)
      if (!this.reduced) this.ripple(this.surface, tank.flow === 'in' ? 0.03 : 0.009)
    }
    if (this.waterSurface) {
      const [sx, sz] = parts.surfaceAt(clamp(water, 0.002, 0.998))
      this.waterSurface.visible = water > 0
      this.waterSurface.position.y = waterY
      this.waterSurface.scale.set(sx, 1, sz)
    }
    if (this.float) this.float.position.y = y + 0.02
    if (this.stream) {
      const length = Math.max(parts.top - y, 0.01)
      this.stream.scale.y = length
      this.stream.position.y = y + length / 2
    }
    parts.anchors.volume?.setY(y)
  }

  private ripple(mesh: Mesh, amplitude: number): void {
    const position = mesh.geometry.getAttribute('position')
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index)
      const z = position.getZ(index)
      position.setY(
        index,
        amplitude *
          (Math.sin(x * 5 + this.time * 1.7) + Math.sin(z * 4 - this.time * 1.3 + x * 2)) *
          0.5,
      )
    }
    position.needsUpdate = true
  }

  private moveDial(): void {
    if (!this.dial) return
    // Manometr doim kameraga qaraydi — raqamni har tomondan o'qish mumkin
    this.dial.group.quaternion.copy(this.camera.quaternion)
    this.dial.needle.rotation.z = MathUtils.degToRad(
      135 - clamp(this.shown.pressure, 0, 1.08) * 270,
    )
  }

  private moveDrops(): void {
    if (!this.drops || !this.tank) return
    const { mesh, curve } = this.drops
    const matrix = new Matrix4()
    const point = new Vector3()
    for (let index = 0; index < mesh.count; index += 1) {
      const progress = (index / mesh.count + this.time * 0.22) % 1
      curve.getPointAt(progress, point)
      matrix.makeTranslation(point.x, point.y, point.z)
      mesh.setMatrixAt(index, matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  private reportAnchors(parts: Parts): void {
    const size = this.renderer.domElement
    const width = size.clientWidth
    const height = size.clientHeight
    const points: AnchorPoint[] = []
    for (const [key, position] of Object.entries(parts.anchors) as [AnchorKey, Vector3][]) {
      const projected = position.clone().project(this.camera)
      points.push({
        key,
        x: ((projected.x + 1) / 2) * width,
        y: ((1 - projected.y) / 2) * height,
        behind: projected.z > 1,
      })
    }
    this.onAnchors(points)
  }

  // ── Model ─────────────────────────────────────────────────────────────────

  private clear(): void {
    this.model.traverse((object: Object3D) => {
      const mesh = object as Mesh
      mesh.geometry?.dispose()
      const materials: Material[] = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : []
      for (const material of materials) {
        ;(material as MeshBasicMaterial).map?.dispose()
        material.dispose()
      }
      if (object instanceof InstancedMesh) object.dispose()
    })
    this.model.clear()
    this.surface = null
    this.waterSurface = null
    this.float = null
    this.stream = null
    this.dial = null
    this.drops = null
  }

  private build(tank: SceneTank, dark: boolean): void {
    this.clear()
    const steel = new MeshStandardMaterial({
      color: dark ? 0x9aa7b5 : STEEL,
      metalness: 0.75,
      roughness: 0.32,
    })
    this.parts =
      tank.shape === 'cascade' ? this.buildCascade(tank, steel) : this.buildTank(tank, steel, dark)
    this.buildGround(tank, this.parts, dark)
    if (tank.pressure !== null) this.buildDial(tank, this.parts, steel)
    if (tank.flow) this.buildFlow(tank, this.parts)
  }

  private glass(): MeshStandardMaterial {
    return new MeshStandardMaterial({
      color: 0xdbe7f3,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.17,
      side: DoubleSide,
      depthWrite: false,
    })
  }

  private liquid(color: string | number, plane: Plane, opacity: number): MeshStandardMaterial {
    return new MeshStandardMaterial({
      color,
      metalness: 0,
      roughness: 0.22,
      transparent: true,
      opacity,
      clippingPlanes: [plane],
    })
  }

  private add<T extends Object3D>(object: T, x = 0, y = 0, z = 0, order = 0): T {
    object.position.set(x, y, z)
    object.renderOrder = order
    this.model.add(object)
    return object
  }

  private buildTank(tank: SceneTank, steel: MeshStandardMaterial, dark: boolean): Parts {
    let parts: Parts
    let shell: BufferGeometry[]
    let body: () => BufferGeometry

    if (tank.shape === 'horizontal') {
      const radius = 0.95
      const length = 2 * radius * clamp(tank.lengthRatio ?? 2.1, 1.3, 2.3)
      const turned = (geometry: BufferGeometry) => geometry.rotateZ(Math.PI / 2)
      const dome = (side: 1 | -1) =>
        new SphereGeometry(radius, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2)
          .scale(1, 0.24, 1)
          .rotateZ(side === 1 ? -Math.PI / 2 : Math.PI / 2)
          .translate((side * length) / 2, 0, 0)
      shell = [turned(new CylinderGeometry(radius, radius, length, 64, 1, true)), dome(1), dome(-1)]
      body = () => turned(new CylinderGeometry(radius * 0.975, radius * 0.975, length * 0.99, 64))
      for (const x of [-length / 2, -length / 6, length / 6, length / 2]) {
        this.add(
          new Mesh(new TorusGeometry(radius + 0.01, 0.022, 10, 72).rotateY(Math.PI / 2), steel),
          x,
        )
      }
      if (!tank.underground) {
        for (const x of [-length * 0.3, length * 0.3]) {
          this.add(new Mesh(new BoxGeometry(0.22, 0.5, radius * 1.5), steel), x, -radius - 0.12)
        }
      }
      parts = {
        bottom: -radius * 0.975,
        top: radius * 0.975,
        radius,
        round: false,
        probe: true,
        surfaceAt: (level) => [length * 0.495, radius * 1.95 * Math.sqrt(level - level * level)],
        anchors: {
          volume: new Vector3(-length / 2, 0, radius * 0.4),
          temperature: new Vector3(length / 2 + 0.1, radius * 0.45, 0),
          water: new Vector3(-length * 0.16, -radius, radius * 0.25),
          flow: new Vector3(length / 2 + 0.75, -radius * 0.72, 0),
        },
      }
    } else if (tank.shape === 'vertical') {
      const height = 2.5
      const radius = (height * clamp(tank.widthRatio ?? 0.62, 0.35, 1.15)) / 2
      shell = [
        new CylinderGeometry(radius, radius, height, 64, 1, true),
        new SphereGeometry(radius, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2)
          .scale(1, 0.2, 1)
          .translate(0, height / 2, 0),
      ]
      body = () => new CylinderGeometry(radius * 0.975, radius * 0.975, height * 0.99, 64)
      for (const y of [-height / 2, -height / 6, height / 6, height / 2]) {
        this.add(
          new Mesh(new TorusGeometry(radius + 0.01, 0.022, 10, 72).rotateX(Math.PI / 2), steel),
          0,
          y,
        )
      }
      parts = {
        bottom: -height * 0.495,
        top: height * 0.495,
        radius: height / 2,
        round: true,
        probe: true,
        surfaceAt: () => [radius * 0.975, radius * 0.975],
        anchors: {
          volume: new Vector3(-radius, 0, 0),
          temperature: new Vector3(radius, height * 0.3, 0),
          water: new Vector3(-radius * 0.6, -height / 2, radius * 0.6),
          flow: new Vector3(radius + 0.75, -height / 2 + 0.28, 0),
        },
      }
    } else if (tank.shape === 'rect') {
      const height = 1.7
      const length = height * clamp(tank.lengthRatio ?? 1.9, 0.8, 2.6)
      const width = height * clamp(tank.widthRatio ?? 1, 0.5, 1.5)
      shell = [new BoxGeometry(length, height, width)]
      body = () => new BoxGeometry(length * 0.98, height * 0.98, width * 0.98)
      this.add(
        new LineSegments(
          new EdgesGeometry(new BoxGeometry(length, height, width)),
          new LineBasicMaterial({ color: dark ? 0xcbd5e1 : 0x64748b }),
        ),
      )
      parts = {
        bottom: -height * 0.49,
        top: height * 0.49,
        radius: height / 2,
        round: false,
        probe: true,
        surfaceAt: () => [length * 0.49, width * 0.49],
        anchors: {
          volume: new Vector3(-length / 2, 0, width / 2),
          temperature: new Vector3(length / 2, height * 0.3, width / 2),
          water: new Vector3(-length * 0.2, -height / 2, width / 2),
          flow: new Vector3(length / 2 + 0.75, -height / 2 + 0.24, 0),
        },
      }
    } else {
      const radius = 1.28
      shell = [new SphereGeometry(radius, 64, 40)]
      body = () => new SphereGeometry(radius * 0.975, 64, 40)
      this.add(new Mesh(new TorusGeometry(radius + 0.01, 0.03, 10, 80).rotateX(Math.PI / 2), steel))
      for (let index = 0; index < 6; index += 1) {
        const angle = (index / 6) * Math.PI * 2
        this.add(
          new Mesh(new CylinderGeometry(0.05, 0.05, radius + 0.35, 14), steel),
          Math.cos(angle) * radius,
          -(radius + 0.35) / 2,
          Math.sin(angle) * radius,
        )
      }
      parts = {
        bottom: -radius * 0.975,
        top: radius * 0.975,
        radius,
        round: true,
        probe: true,
        surfaceAt: (level) => {
          const size = radius * 1.95 * Math.sqrt(level - level * level)
          return [size, size]
        },
        anchors: {
          volume: new Vector3(-radius, 0, 0),
          temperature: new Vector3(radius * 0.9, radius * 0.45, 0),
          water: new Vector3(-radius * 0.2, -radius, radius * 0.3),
          flow: new Vector3(radius + 0.75, -radius * 0.8, 0),
        },
      }
    }

    // Suyuqlik, uning sirti va tubidagi suv; shisha qobiq — hammasidan keyin chiziladi
    this.add(new Mesh(body(), this.liquid(tank.color, this.levelPlane, 0.86)), 0, 0, 0, 1)
    const flat = () =>
      parts.round
        ? new RingGeometry(0.001, 1, 56, 10).rotateX(-Math.PI / 2)
        : new PlaneGeometry(2, 2, 36, 12).rotateX(-Math.PI / 2)
    this.surface = this.add(
      new Mesh<BufferGeometry, MeshStandardMaterial>(
        flat(),
        new MeshStandardMaterial({
          color: new Color(tank.color).lerp(new Color(0xffffff), 0.28),
          roughness: 0.12,
          transparent: true,
          opacity: 0.92,
          side: DoubleSide,
        }),
      ),
      0,
      0,
      0,
      2,
    )
    this.add(
      new Mesh(body().scale(1.004, 1.004, 1.004), this.liquid(WATER, this.waterPlane, 0.92)),
      0,
      0,
      0,
      3,
    )
    this.waterSurface = this.add(
      new Mesh(
        flat(),
        new MeshStandardMaterial({
          color: WATER,
          transparent: true,
          opacity: 0.6,
          side: DoubleSide,
        }),
      ),
      0,
      0,
      0,
      0,
    )
    for (const geometry of shell) this.add(new Mesh(geometry, this.glass()), 0, 0, 0, 5)

    // Pastki va yuqori chegaralar — qobiqdagi chiziqlar
    this.limitLine(parts, tank.min, 0xdc2626)
    this.limitLine(parts, tank.max, 0xd97706)

    // Lyuk va quyish quvuri (chapda), sarf quvuri (o'ngda pastda)
    const neck = tank.underground ? 0.75 : 0.22
    this.add(new Mesh(new CylinderGeometry(0.2, 0.2, neck, 28), steel), 0, parts.top + neck / 2)
    this.add(
      new Mesh(new CylinderGeometry(0.26, 0.26, 0.06, 28), steel),
      0,
      parts.top + neck + 0.02,
    )
    this.pipe(this.inletCurve(parts), steel)
    this.pipe(this.outletCurve(parts), steel)

    // Daraja o'lchagich: tik tayoqcha va suzuvchi halqa
    this.add(
      new Mesh(
        new CylinderGeometry(0.018, 0.018, parts.top - parts.bottom, 10),
        new MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.4, roughness: 0.3 }),
      ),
      0.34,
      (parts.top + parts.bottom) / 2,
    )
    this.float = this.add(
      new Mesh(
        new TorusGeometry(0.075, 0.032, 12, 28).rotateX(Math.PI / 2),
        new MeshStandardMaterial({ color: 0xffffff, emissive: 0xef4444, emissiveIntensity: 0.5 }),
      ),
      0.34,
      0,
      0,
      4,
    )
    if (tank.flow === 'in') {
      this.stream = this.add(
        new Mesh(
          new CylinderGeometry(0.05, 0.075, 1, 14),
          new MeshStandardMaterial({ color: tank.color, transparent: true, opacity: 0.85 }),
        ),
        this.inletCurve(parts).getPointAt(1).x,
      )
    }
    return parts
  }

  private limitLine(parts: Parts, level: number, color: number): void {
    if (level <= 0.01 || level >= 0.995) return
    const y = parts.bottom + level * (parts.top - parts.bottom)
    const [sx, sz] = parts.surfaceAt(level)
    const grow = 1.03
    const points: Vector3[] = []
    if (parts.round) {
      for (let index = 0; index < 72; index += 1) {
        const angle = (index / 72) * Math.PI * 2
        points.push(new Vector3(Math.cos(angle) * sx * grow, y, Math.sin(angle) * sz * grow))
      }
    } else {
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        points.push(new Vector3(x * sx * grow, y, z * sz * grow))
      }
    }
    this.add(
      new LineLoop(
        new BufferGeometry().setFromPoints(points),
        new LineBasicMaterial({ color, transparent: true, opacity: 0.95 }),
      ),
      0,
      0,
      0,
      6,
    )
  }

  private inletCurve(parts: Parts): CatmullRomCurve3 {
    const edge = parts.anchors.volume?.x ?? -1
    const x = edge * 0.55
    return new CatmullRomCurve3([
      new Vector3(edge - 0.75, parts.top + 0.5, 0),
      new Vector3(x - 0.3, parts.top + 0.5, 0),
      new Vector3(x - 0.02, parts.top + 0.44, 0),
      new Vector3(x, parts.top + 0.2, 0),
      new Vector3(x, parts.top - 0.06, 0),
    ])
  }

  private outletCurve(parts: Parts): CatmullRomCurve3 {
    const end = parts.anchors.flow ?? new Vector3(2, -1, 0)
    return new CatmullRomCurve3([
      new Vector3(end.x - 1, end.y, 0),
      new Vector3(end.x - 0.3, end.y, 0),
      new Vector3(end.x, end.y, 0),
    ])
  }

  private pipe(curve: CatmullRomCurve3, steel: MeshStandardMaterial): void {
    const tube = steel.clone()
    tube.transparent = true
    tube.opacity = 0.5
    this.add(new Mesh(new TubeGeometry(curve, 48, 0.065, 14), tube), 0, 0, 0, 4)
  }

  /** Gaz ballonlari: hajm bosimga mutanosib — har bir ballon ichidagi rang shuncha to'ladi */
  private buildCascade(tank: SceneTank, steel: MeshStandardMaterial): Parts {
    const count = clamp(Math.round(tank.cylinders), 1, 24)
    const columns = Math.min(count, count > 12 ? 8 : count > 6 ? 6 : count)
    const rows = Math.ceil(count / columns)
    const radius = 0.21
    const gap = 0.5
    const body = 1.55
    const half = body / 2 + radius
    const inner = new InstancedMesh(
      new CapsuleGeometry(radius * 0.86, body, 10, 24),
      this.liquid(tank.color, this.levelPlane, 0.9),
      count,
    )
    const outer = new InstancedMesh(new CapsuleGeometry(radius, body, 10, 28), this.glass(), count)
    const valves = new InstancedMesh(new CylinderGeometry(0.06, 0.09, 0.16, 16), steel, count)
    const width = (columns - 1) * gap
    const depth = (rows - 1) * gap
    for (let index = 0; index < count; index += 1) {
      const x = (index % columns) * gap - width / 2
      const z = Math.floor(index / columns) * gap - depth / 2
      inner.setMatrixAt(index, new Matrix4().makeTranslation(x, 0, z))
      outer.setMatrixAt(index, new Matrix4().makeTranslation(x, 0, z))
      valves.setMatrixAt(index, new Matrix4().makeTranslation(x, half + 0.06, z))
    }
    this.add(inner, 0, 0, 0, 1)
    this.add(outer, 0, 0, 0, 5)
    this.add(valves)
    // Ballonlar ustidagi umumiy quvur va rama
    for (let row = 0; row < rows; row += 1) {
      this.add(
        new Mesh(new CylinderGeometry(0.035, 0.035, width + 0.5, 12).rotateZ(Math.PI / 2), steel),
        0,
        half + 0.17,
        row * gap - depth / 2,
      )
    }
    this.add(
      new LineSegments(
        new EdgesGeometry(new BoxGeometry(width + 0.7, half * 2 + 0.1, depth + 0.7)),
        new LineBasicMaterial({ color: 0x94a3b8 }),
      ),
    )
    const edge = width / 2 + 0.35
    return {
      bottom: -half * 0.96,
      top: half * 0.96,
      radius: half,
      round: false,
      probe: false,
      surfaceAt: () => [0, 0],
      anchors: {
        volume: new Vector3(-edge, 0, depth / 2 + 0.35),
        temperature: new Vector3(edge, half * 0.35, depth / 2 + 0.35),
        flow: new Vector3(edge + 0.75, half + 0.17, 0),
      },
    }
  }

  /** Yer: ustida turgan rezervuar ostida soya, yer ostidagisida — ustidagi tuproq kesimi */
  private buildGround(tank: SceneTank, parts: Parts, dark: boolean): void {
    if (tank.underground && tank.shape !== 'cascade') {
      const y = parts.top + 0.7
      const edge = Math.abs(parts.anchors.volume?.x ?? 1.5) + 1.1
      const slab = new Mesh(
        new BoxGeometry(edge * 2, 0.07, 3),
        new MeshStandardMaterial({
          color: dark ? 0x64748b : 0x94a3b8,
          roughness: 0.95,
          transparent: true,
          opacity: 0.55,
        }),
      )
      this.add(slab, 0, y, 0, 7)
      const depth = y - parts.bottom + 0.3
      this.add(
        new LineSegments(
          new EdgesGeometry(new BoxGeometry(edge * 2, depth, 3)),
          new LineBasicMaterial({
            color: dark ? 0xa8845c : 0xa47148,
            transparent: true,
            opacity: 0.55,
          }),
        ),
        0,
        y - depth / 2,
      )
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) return
    const gradient = context.createRadialGradient(128, 128, 10, 128, 128, 126)
    gradient.addColorStop(0, dark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.32)')
    gradient.addColorStop(1, 'rgba(15,23,42,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 256, 256)
    const extra = tank.shape === 'horizontal' ? 0.36 : tank.shape === 'sphere' ? 0.36 : 0.03
    const shadow = new Mesh(
      new PlaneGeometry(7.4, 4.2).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        map: new CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
      }),
    )
    this.add(shadow, 0, -parts.radius - extra, 0, -1)
  }

  /** Manometr: yashil — ishchi bosim, sariq — past, qizil — ruxsat etilgandan yuqori */
  private buildDial(tank: SceneTank, parts: Parts, steel: MeshStandardMaterial): void {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (context) {
      const angle = (value: number) => ((135 + clamp(value, 0, 1.08) * 270) * Math.PI) / 180
      context.fillStyle = '#ffffff'
      context.beginPath()
      context.arc(128, 128, 126, 0, Math.PI * 2)
      context.fill()
      context.lineWidth = 20
      for (const [from, to, color] of [
        [0, tank.pressureMin, '#f59e0b'],
        [tank.pressureMin, 1, '#16a34a'],
        [1, 1.08, '#dc2626'],
      ] as const) {
        if (to <= from) continue
        context.strokeStyle = color
        context.beginPath()
        context.arc(128, 128, 100, angle(from), angle(to))
        context.stroke()
      }
      context.strokeStyle = '#0f172a'
      context.lineWidth = 5
      for (let tick = 0; tick <= 10; tick += 1) {
        const at = angle(tick / 10)
        context.beginPath()
        context.moveTo(128 + Math.cos(at) * 84, 128 + Math.sin(at) * 84)
        context.lineTo(128 + Math.cos(at) * 68, 128 + Math.sin(at) * 68)
        context.stroke()
      }
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    const group = new Group()
    group.add(new Mesh(new CircleGeometry(0.33, 48), new MeshBasicMaterial({ map: texture })))
    group.add(new Mesh(new TorusGeometry(0.335, 0.035, 14, 56), steel))
    const needle = new Group()
    const hand = new Mesh(
      new BoxGeometry(0.026, 0.25, 0.01),
      new MeshBasicMaterial({ color: 0xb91c1c }),
    )
    hand.position.set(0, 0.1, 0.02)
    needle.add(hand)
    const cap = new Mesh(new CircleGeometry(0.035, 24), new MeshBasicMaterial({ color: 0x0f172a }))
    cap.position.z = 0.03
    group.add(needle, cap)

    const cascade = tank.shape === 'cascade'
    const x = cascade ? 0 : Math.abs(parts.anchors.volume?.x ?? 1) * 0.5
    const stalk = cascade ? 0.3 : 0.34
    const y = parts.top + stalk
    this.add(new Mesh(new CylinderGeometry(0.03, 0.03, stalk + 0.1, 12), steel), x, y - stalk / 2)
    this.add(group, x, y + 0.34, 0, 8)
    parts.anchors.pressure = new Vector3(x, y + 0.72, 0)
    this.dial = { group, needle }
  }

  private buildFlow(tank: SceneTank, parts: Parts): void {
    const curve =
      tank.shape === 'cascade'
        ? new CatmullRomCurve3([
            new Vector3(-(parts.anchors.flow?.x ?? 1.5) + 0.9, parts.anchors.flow?.y ?? 1, 0),
            (parts.anchors.flow ?? new Vector3(1.5, 1, 0)).clone(),
          ])
        : tank.flow === 'in'
          ? this.inletCurve(parts)
          : this.outletCurve(parts)
    const mesh = new InstancedMesh(
      new SphereGeometry(0.042, 12, 10),
      new MeshStandardMaterial({
        color: tank.color,
        emissive: new Color(tank.color),
        emissiveIntensity: 0.35,
      }),
      tank.flow === 'in' ? 12 : 7,
    )
    mesh.frustumCulled = false
    this.add(mesh, 0, 0, 0, 3)
    this.drops = { mesh, curve }
    this.moveDrops()
  }
}
