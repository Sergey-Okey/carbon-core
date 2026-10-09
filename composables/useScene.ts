import * as THREE from 'three'
import { gsap } from 'gsap'

export interface SceneStep {
  id: number
  title: string
  subtitle: string
  description: string
  cta: string
  ctaHref?: string
}

const SCENE_STEPS: SceneStep[] = [
  {
    id: 1,
    title: 'Сфокусируйтесь',
    subtitle: 'на важном',
    description:
      'COF — минималистичная система для тех, кто хочет управлять задачами, привычками и видеть прогресс без лишнего шума.',
    cta: 'Начать',
  },
  {
    id: 2,
    title: 'Три — число',
    subtitle: 'осознанности',
    description:
      'Длинные списки создают иллюзию занятости. Правило трёх на каждый горизонт осввобождает внимание.',
    cta: 'Понятно',
  },
  {
    id: 3,
    title: 'Видеть',
    subtitle: 'путь',
    description:
      'Интерактивная доска позволяет строить маршрут развития: добавляйте этапы, связывайте их, отмечайте пройденное.',
    cta: 'Увидеть доску',
  },
  {
    id: 4,
    title: 'Всё, что',
    subtitle: 'нужно',
    description:
      'Привычки, задачи, цели, аналитика и фокус-сессии в одном приложении.',
    cta: 'Изучить инструменты',
  },
  {
    id: 5,
    title: 'Только',
    subtitle: 'ваши',
    description:
      'Облачный аккаунт синхронизирует данные между устройствами, а экспорт и резервные копии оставляют контроль у вас.',
    cta: 'О безопасности',
  },
  {
    id: 6,
    title: 'Независимая',
    subtitle: 'разработка',
    description:
      'COF создаётся одним разработчиком как персональный инструмент для осознанного управления задачами.',
    cta: 'Поддержать',
  },
  {
    id: 7,
    title: 'Начните',
    subtitle: 'сегодня',
    description:
      'Создайте три задачи и почувствуйте, как фокус меняет всё.',
    cta: 'Открыть COF',
  },
]

export type SceneColorToken =
  | '--color-accent'
  | '--color-success'
  | '--color-warning'
  | '--color-error'
  | '--color-surface-1'
  | '--color-surface-2'

const SCENE_COLORS: Record<number, SceneColorToken[]> = {
  1: ['--color-accent', '--color-surface-2'],
  2: ['--color-success', '--color-accent'],
  3: ['--color-warning', '--color-accent'],
  4: ['--color-accent', '--color-success', '--color-warning'],
  5: ['--color-error', '--color-success'],
  6: ['--color-warning', '--color-surface-2'],
  7: ['--color-accent'],
}

const PARTICLE_COUNT = 240

class SceneManager {
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private particles!: THREE.Points
  private light: THREE.AmbientLight
  private particlePositions: THREE.Vector3[] = []
  private targetPositions: THREE.Vector3[] = []
  private particleColors: THREE.Color[] = []
  private targetColors: THREE.Color[] = []
  private connectLines: THREE.LineSegments
  private lineGeometry: THREE.BufferGeometry
  private clock: THREE.Clock
  private mouse: THREE.Vector2
  private currentScene = 1
  private raycaster: THREE.Raycaster
  private animationId: number | null = null

  constructor(
    canvas: HTMLCanvasElement,
    private onUpdate: (progress: number) => void
  ) {
    this.scene = new THREE.Scene()

    const fov = 45
    const aspect = canvas.clientWidth / canvas.clientHeight
    const near = 0.1
    const far = 2000
    this.camera = new THREE.PerspectiveCamera(fov, aspect, near, far)
    this.camera.position.z = 4

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

    const geometry = new THREE.BufferGeometry()
    const positions = new Float32Array(PARTICLE_COUNT * 3)
    const colors = new Float32Array(PARTICLE_COUNT * 3)

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      positions[i * 3] = 0
      positions[i * 3 + 1] = 0
      positions[i * 3 + 2] = 0
      colors[i * 3] = 1
      colors[i * 3 + 1] = 1
      colors[i * 3 + 2] = 1
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

    const material = new THREE.PointsMaterial({
      size: 0.032,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })

    this.particles = new THREE.Points(geometry, material)
    this.scene.add(this.particles)

    this.light = new THREE.AmbientLight(0xffffff, 0.72)
    this.scene.add(this.light)

    this.lineGeometry = new THREE.BufferGeometry()
    const linePositions = new Float32Array(1)
    this.lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3))
    const lineMaterial = new THREE.LineBasicMaterial({
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    })
    this.connectLines = new THREE.LineSegments(this.lineGeometry, lineMaterial)
    this.scene.add(this.connectLines)

    this.clock = new THREE.Clock()
    this.mouse = new THREE.Vector2(0, 0)
    this.raycaster = new THREE.Raycaster()

    this.initParticles()
    this.generateTargets(1)
    this.animate()

    window.addEventListener('resize', this.handleResize)
  }

  private initParticles() {
    this.particlePositions = []
    this.particleColors = []
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particlePositions.push(new THREE.Vector3())
      this.particleColors.push(new THREE.Color())
    }
  }

  private generateTargets(scene: number) {
    this.targetPositions = []
    this.targetColors = []

    const configs: Record<number, (i: number) => { pos: THREE.Vector3; colorIndex: number }> = {
      1: (i) => {
        const group = Math.floor(i / 80)
        const groupAngle = (group / 3) * Math.PI * 2
        const radius = 0.8
        const angle = groupAngle + (i % 80) * 0.08
        return {
          pos: new THREE.Vector3(
            Math.cos(angle) * radius + Math.cos(groupAngle) * 0.3,
            Math.sin(angle) * radius + 0.1,
            (Math.random() - 0.5) * 0.4
          ),
          colorIndex: group % 2,
        }
      },
      2: (i) => {
        const col = i % 3
        const colX = (col - 1) * 0.6
        const y = (i / 3 - 40) * 0.024
        return {
          pos: new THREE.Vector3(
            colX + (Math.random() - 0.5) * 0.1,
            y,
            (Math.random() - 0.5) * 0.3
          ),
          colorIndex: col,
        }
      },
      3: (i) => {
        const progress = i / PARTICLE_COUNT
        const x = (progress - 0.5) * 3.2
        const y = Math.sin(progress * Math.PI) * 0.4
        return {
          pos: new THREE.Vector3(x, y, (Math.random() - 0.5) * 0.2),
          colorIndex: progress < 0.5 ? 0 : 1,
        }
      },
      4: (i) => {
        const group = Math.floor(i / 80)
        const cx = (group - 1) * 0.7
        const angle = (i % 80) * 0.08
        const r = 0.4 + Math.random() * 0.2
        return {
          pos: new THREE.Vector3(
            cx + Math.cos(angle) * r,
            Math.sin(angle) * r + 0.1,
            (Math.random() - 0.5) * 0.3
          ),
          colorIndex: group,
        }
      },
      5: (i) => {
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + Math.PI
        const radius = 0.8
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius * 0.9
        if (x < 0 && Math.abs(x) < 0.15) {
          return {
            pos: new THREE.Vector3(x, y, 0.2 + Math.random() * 0.2),
            colorIndex: 0,
          }
        }
        return {
          pos: new THREE.Vector3(x, y, (Math.random() - 0.5) * 0.2),
          colorIndex: y > 0 ? 1 : 0,
        }
      },
      6: (i) => {
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2
        const r = 0.3 + Math.sin(i * 0.1) * 0.5
        return {
          pos: new THREE.Vector3(
            Math.cos(angle) * r,
            Math.sin(angle) * r * 0.8,
            (Math.random() - 0.5) * 0.3
          ),
          colorIndex: i % 2,
        }
      },
      7: (i) => {
        return {
          pos: new THREE.Vector3(0, 0, 0),
          colorIndex: 0,
        }
      },
    }

    const colors = SCENE_COLORS[scene] || ['--color-accent']
    const sceneConfig = configs[scene] || configs[1]

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const { pos, colorIndex } = sceneConfig(i)
      this.targetPositions.push(pos)
      const cssColor = colors[colorIndex % colors.length]
      const hex = this.getCssVariable(cssColor)
      this.targetColors.push(new THREE.Color(hex))
    }
  }

  private getCssVariable(name: string): string {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    return value || '#ffffff'
  }

  private updateConnectionLines() {
    const positions: number[] = []
    const threshold = 0.64

    for (let i = 0; i < this.particlePositions.length; i++) {
      const pi = this.particlePositions[i]
      for (let j = i + 1; j < this.particlePositions.length; j++) {
        const pj = this.particlePositions[j]
        const dx = pi.x - pj.x
        const dy = pi.y - pj.y
        const dz = pi.z - pj.z
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (dist < threshold) {
          positions.push(pi.x, pi.y, pi.z)
          positions.push(pj.x, pj.y, pj.z)
        }
      }
    }

    this.lineGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(positions), 3)
    )
    this.lineGeometry.attributes.position.needsUpdate = true
  }

  private animate = () => {
    const elapsed = this.clock.getElapsedTime()

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const pos = this.particlePositions[i]
      const target = this.targetPositions[i]
      const t = 0.05
      pos.x += (target.x - pos.x) * t
      pos.y += (target.y - pos.y) * t
      pos.z += (target.z - pos.z) * t

      const mouseInfluence = 0.02 * Math.sin(elapsed * 0.5 + i)
      pos.x += Math.sin(elapsed * 0.3 + i * 0.1) * mouseInfluence
      pos.y += Math.cos(elapsed * 0.2 + i * 0.2) * mouseInfluence

      if (this.mouse.x && this.mouse.y) {
        const mx = (this.mouse.x * 0.5 + 0.5) * 2 - 1
        const my = -(this.mouse.y * 0.5 + 0.5) * 2 + 1
        const dx = mx - pos.x
        const dy = my - pos.y
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < 0.4 && dist > 0.001) {
          const force = (0.4 - dist) / 0.4 * 0.02
          pos.x -= dx / dist * force
          pos.y -= dy / dist * force
        }
      }
    }

    const posAttr = this.particles.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      posAttr.setXYZ(i, this.particlePositions[i].x, this.particlePositions[i].y, this.particlePositions[i].z)
    }
    posAttr.needsUpdate = true

    const colorAttr = this.particles.geometry.attributes.color as THREE.BufferAttribute
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const color = this.particleColors[i]
      const targetColor = this.targetColors[i]
      color.r += (targetColor.r - color.r) * 0.05
      color.g += (targetColor.g - color.g) * 0.05
      color.b += (targetColor.b - color.b) * 0.05
      colorAttr.setXYZ(i, color.r, color.g, color.b)
    }
    colorAttr.needsUpdate = true

    this.updateConnectionLines()

    const rotation = elapsed * 0.02
    this.particles.rotation.y = rotation
    this.particles.rotation.x = Math.sin(elapsed * 0.05) * 0.06

    this.renderer.render(this.scene, this.camera)
    this.animationId = requestAnimationFrame(this.animate)
  }

  setScene(scene: number) {
    if (scene === this.currentScene) return

    this.generateTargets(scene)
    this.onUpdate(scene / 7)

    gsap.to(this.light, {
      intensity: 0.6 + (8 - scene) * 0.04,
      duration: 1.2,
      ease: 'power2.out',
    })

    gsap.to(this.particles.material, {
      opacity: 0.6 + (8 - scene) * 0.04,
      duration: 1.2,
      ease: 'power2.out',
    })

    this.currentScene = scene
  }

  setMouse(x: number, y: number) {
    this.mouse.x = x
    this.mouse.y = y
  }

  resize() {
    this.handleResize()
  }

  private handleResize = () => {
    const canvas = this.renderer.domElement
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  getProgress() {
    return this.currentScene / 7
  }

  destroy() {
    if (this.animationId) cancelAnimationFrame(this.animationId)
    window.removeEventListener('resize', this.handleResize)
    this.renderer.dispose()
  }
}

export function useScene(canvas: HTMLCanvasElement, onUpdate: (progress: number) => void) {
  const manager = new SceneManager(canvas, onUpdate)

  return {
    setScene: (scene: number) => manager.setScene(scene),
    setMouse: (x: number, y: number) => manager.setMouse(x, y),
    resize: () => manager.resize(),
    getProgress: () => manager.getProgress(),
    destroy: () => manager.destroy(),
  }
}

export { SCENE_STEPS }
