import type { Mesh, Program, Renderer, Vec2 } from 'ogl'

type Rgb = { r: number; g: number; b: number }

type Uniform = { value: unknown }

export interface HeroGlowHandle {
  setProgress: (value: number) => void
  dispose: () => void
}

interface ShaderGlow {
  canvas: HTMLCanvasElement
  fragment: string
  uniforms: Record<string, Uniform>
  reduceMotion: boolean
  alpha: boolean
  // Цвета шейдера читаются из токенов страницы, поэтому их надо переснимать
  // и при смене темы, и на первом кадре.
  sync: (uniforms: Record<string, Uniform>) => void
  // Второй контекст на странице держат в резерве, пока секции нет во вьюпорте.
  pauseWhenHidden?: boolean
}

const VERTEX = `
attribute vec2 position;

void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`

const FRAGMENT = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uProgress;
uniform vec3 uBg;
uniform vec3 uGlow;
uniform float uLight;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uResolution.x / uResolution.y;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);

  vec3 color = uBg;

  // Обтекание: световые струи скользят вверх-вниз по левому и правому краям экрана.
  float streamA = 0.55 + 0.45 * sin(uv.y * 5.2 - uTime * 1.15);
  float streamB = 0.55 + 0.45 * sin(uv.y * 4.3 + uTime * 0.95);
  float rimL = exp(-(p.x + aspect * 0.5) * (p.x + aspect * 0.5) * 26.0) * streamA;
  float rimR = exp(-(aspect * 0.5 - p.x) * (aspect * 0.5 - p.x) * 26.0) * streamB;
  float rim = (rimL + rimR) * (0.42 + 0.3 * uProgress);

  float grain = hash21(gl_FragCoord.xy + floor(uTime * 6.0)) - 0.5;

  // Свет стелется широкой волной по нижнему краю всего экрана,
  // ядро у края выбелено, края чуть тусклее середины.
  // Частоты ниже ~0.2 Гц: амплитуда волны всего 14 %, при быстром темпе
  // это читается как дрожание, а не как наплыв.
  float sway = sin(uTime * 0.3) * 0.14;
  float pulse = 0.92 + 0.08 * sin(uTime * 0.7);
  float band = exp(-p.y * p.y * 3.4);
  float dx = p.x - sway;
  float spread = exp(-dx * dx * 0.28);
  float ripple = 0.86 + 0.14 * sin(p.x * 3.6 - uTime * 1.0);
  float floorGlow = band * mix(0.12, 1.0, spread) * ripple * pulse * (0.95 + uProgress * 0.4);

  if (uLight > 0.5) {
    // Синий свет по светлому фону читаем кольцом лёгкого затемнения вокруг волны.
    // Дальние поля остаются ровно --color-bg: ни шва, ни горизонтальной полосы.
    float lightAmt = 1.0 - exp(-(floorGlow * 0.9 + rim) * 2.4);
    float shade = floorGlow * exp(-floorGlow * 1.2);
    color = uBg - shade * 0.14;
    color = mix(color, uGlow, lightAmt);
    color += grain * 0.006;
  } else {
    float amt = clamp(floorGlow, 0.0, 1.0);
    vec3 lit = mix(uGlow, vec3(1.0), pow(amt, 1.5) * 0.9);
    color += lit * amt * 1.7;
    color += grain * 0.02;
  }

  gl_FragColor = vec4(color, 1.0);
}
`

// Подсветка пятой секции — та же волна, что стелется по нижнему краю hero,
// только окрашенная тремя акцентами и дышащая вдвое медленнее. Форма общая,
// раздельно лишь цвет: поэтому у света нет ни края, ни силуэта круга.
const DAY_FRAGMENT = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uAmount;
uniform float uLight;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Линза по горизонтали полосы в долях ширины, а не в пикселях: цвета держат
// свои места и на 390, и на 1440.
float lens(float x, float c, float s) {
  float d = (x - c) / s;
  return exp(-d * d);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uResolution.x / uResolution.y;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);

  float t = uTime;

  // Волна та же, что в hero: свет стелется по нижнему краю, смещается вбок
  // и идёт рябью. Дыхание медленнее hero в полтора раза — это ещё движение,
  // но уже не пульс, за которым хочется следить.
  float breath = 0.88 + 0.12 * sin(t * 0.42);
  float sway = sin(t * 0.27) * 0.14;
  float band = exp(-p.y * p.y * 3.4);
  float dx = p.x - sway;
  float spread = exp(-dx * dx * 0.28);
  float ripple = 0.86 + 0.14 * sin(p.x * 3.6 - t * 0.8);
  // Полоса кончается не у самой кромки секции, поэтому свет уходит в ноль сам.
  float toe = smoothstep(0.0, 0.10, uv.y);
  float glow = band * mix(0.12, 1.0, spread) * ripple * breath * toe;

  // Три лампы под одной волной: синяя у левого края, голубая по центру,
  // фиолетовая у правого. Ходят с несовпадающими частотами, чтобы цикл
  // не складывался в метроном.
  float wa = lens(uv.x, 0.10 + 0.06 * sin(t * 0.23), 0.30);
  float wb = lens(uv.x, 0.50 + 0.08 * sin(t * 0.19 + 1.7), 0.28);
  float wc = lens(uv.x, 0.90 + 0.06 * sin(t * 0.29 + 3.1), 0.30);
  vec3 tint = (uA * wa + uB * wb + uC * wc) / (wa + wb + wc);

  float grain = hash21(gl_FragCoord.xy + floor(t * 6.0)) - 0.5;
  float cover = clamp(1.0 - exp(-glow * uAmount) + grain * 0.012, 0.0, 1.0);

  // Ядро выбеливается, как в hero: на тёмном фоне цвету нужен горячий центр.
  // На светлом отбеливать нечего — там и так всё белое, и цвет читается
  // самим цветом.
  vec3 col = mix(tint, vec3(1.0), uLight > 0.5 ? 0.0 : pow(cover, 2.0) * 0.45);

  gl_FragColor = vec4(col * cover, cover);
}
`

function parseColor(value: string): Rgb | null {
  const input = value.trim()

  const hex = /^#([0-9a-f]{3,8})$/i.exec(input)
  if (hex) {
    const raw = hex[1]
    const expand = (part: string): number => parseInt(part.repeat(2), 16) / 255
    if (raw.length === 3 || raw.length === 4) {
      return { r: expand(raw[0]), g: expand(raw[1]), b: expand(raw[2]) }
    }
    if (raw.length === 6 || raw.length === 8) {
      return {
        r: parseInt(raw.slice(0, 2), 16) / 255,
        g: parseInt(raw.slice(2, 4), 16) / 255,
        b: parseInt(raw.slice(4, 6), 16) / 255,
      }
    }
  }

  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(input)
  if (rgb) {
    return {
      r: Number(rgb[1]) / 255,
      g: Number(rgb[2]) / 255,
      b: Number(rgb[3]) / 255,
    }
  }

  return null
}

function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return {
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  }
}

function isLightTheme(): boolean {
  return document.documentElement.classList.contains('light-theme')
}

function palette(): { bg: Rgb; glow: Rgb; light: number } {
  const styles = getComputedStyle(document.documentElement)
  const light = isLightTheme()

  const bg =
    parseColor(styles.getPropertyValue('--color-bg')) ?? { r: 0.07, g: 0.07, b: 0.07 }
  const white: Rgb = { r: 1, g: 1, b: 1 }
  // Акцентный «Синий» #2563EB из utils/accentColors.ts: сочный в обеих темах,
  // ядро тёмного свечения выбеливается до белого прямо в шейдере.
  const blue: Rgb = { r: 0x25 / 255, g: 0x63 / 255, b: 0xeb / 255 }

  return {
    bg,
    glow: light ? mix(blue, white, 0.18) : blue,
    light: light ? 1 : 0,
  }
}

// Три акцента той же шкалы: «Синий» и его светлые пары из utils/accentColors.ts.
// Холст прозрачный, свет накладывается как полупрозрачная краска, поэтому на
// светлом фоне пятно читается самим цветом, а не яркостью: его ведут к белому
// совсем чуть-чуть и берут плотнее, иначе на светлой странице свет гаснет.
function dayPalette(): { a: Rgb; b: Rgb; c: Rgb; amount: number; light: number } {
  const light = isLightTheme()
  const white: Rgb = { r: 1, g: 1, b: 1 }
  const blue: Rgb = { r: 0x25 / 255, g: 0x63 / 255, b: 0xeb / 255 }
  const sky: Rgb = { r: 0x7a / 255, g: 0xa2 / 255, b: 0xff / 255 }
  const violet: Rgb = { r: 0xb4 / 255, g: 0x9c / 255, b: 0xff / 255 }
  const soften = (c: Rgb): Rgb => (light ? mix(c, white, 0.12) : c)

  return {
    a: soften(blue),
    b: soften(sky),
    c: soften(violet),
    amount: light ? 0.8 : 1.2,
    light: light ? 1 : 0,
  }
}

async function mountShader(options: ShaderGlow): Promise<HeroGlowHandle | null> {
  const { canvas, fragment, uniforms, reduceMotion, alpha, sync, pauseWhenHidden } = options

  let renderer!: Renderer
  let program!: Program
  let scene!: Mesh
  let resolution!: Vec2

  try {
    const { Renderer, Program, Mesh, Triangle, Vec2 } = await import('ogl')

    renderer = new Renderer({
      canvas,
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
      alpha,
      antialias: false,
      depth: false,
      powerPreference: 'low-power',
    })

    const gl = renderer.gl
    resolution = new Vec2(1, 1)
    // Размер живёт в одном Vec2: его же пишет `renderer.setSize`, его же читает
    // шейдер, поэтому подменять объект в униформе не нужно.
    uniforms.uResolution.value = resolution

    program = new Program(gl, {
      vertex: VERTEX,
      fragment,
      depthTest: false,
      depthWrite: false,
      uniforms,
    })

    scene = new Mesh(gl, { geometry: new Triangle(gl), program })

    const applyPalette = (): void => {
      sync(program.uniforms as Record<string, Uniform>)
    }

    applyPalette()

    const draw = (): void => {
      renderer.render({ scene })
    }

    const resize = (): void => {
      const host = canvas.parentElement
      if (!host) return
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      renderer.setSize(width, height)
      resolution.set(width, height)
      renderer.setViewport(width, height)
      draw()
    }

    resize()

    const observer = new ResizeObserver(resize)
    if (canvas.parentElement) observer.observe(canvas.parentElement)

    let progress = 0
    let target = 0
    let frame = 0
    let last = performance.now()
    const start = last
    let onScreen = true

    const loop = (now: number): void => {
      const delta = Math.min(0.05, (now - last) / 1000)
      last = now
      progress += (target - progress) * (1 - Math.exp(-delta * 7))
      if (program.uniforms.uProgress) program.uniforms.uProgress.value = progress
      program.uniforms.uTime.value = (now - start) / 1000
      draw()
      frame = requestAnimationFrame(loop)
    }

    const startLoop = (): void => {
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(loop)
    }

    const stopLoop = (): void => {
      if (!frame) return
      cancelAnimationFrame(frame)
      frame = 0
    }

    if (!reduceMotion) {
      startLoop()
    } else {
      draw()
    }

    // Пока секции нет на экране, кадры не нужны: второй контекст WebGL держит
    // страницу на гвозде без всякой пользы для пользователя.
    let screen: IntersectionObserver | null = null
    if (pauseWhenHidden && !reduceMotion) {
      screen = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry.isIntersecting
          if (onScreen) {
            startLoop()
          } else {
            stopLoop()
          }
        },
        { rootMargin: '200px' }
      )
      screen.observe(canvas)
    }

    const themeObserver = new MutationObserver(() => {
      applyPalette()
      if (reduceMotion || !onScreen) draw()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })

    canvas.classList.add('is-ready')

    return {
      setProgress(value: number) {
        target = Math.min(1, Math.max(0, value))
        if (reduceMotion) {
          progress = target
          if (program.uniforms.uProgress) program.uniforms.uProgress.value = target
          draw()
        }
      },
      dispose() {
        stopLoop()
        screen?.disconnect()
        themeObserver.disconnect()
        observer.disconnect()
        canvas.classList.remove('is-ready')
        scene.geometry.remove()
        program.remove()
        renderer.gl.getExtension('WEBGL_lose_context')?.loseContext()
      },
    }
  } catch {
    return null
  }
}

export async function mountHeroGlow(
  canvas: HTMLCanvasElement,
  options: { reduceMotion: boolean }
): Promise<HeroGlowHandle | null> {
  if (!import.meta.client) return null

  return mountShader({
    canvas,
    fragment: FRAGMENT,
    reduceMotion: options.reduceMotion,
    alpha: false,
    uniforms: {
      uResolution: { value: null },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uBg: { value: [0, 0, 0] },
      uGlow: { value: [0, 0, 0] },
      uLight: { value: 0 },
    },
    sync(uniforms) {
      const colors = palette()
      uniforms.uBg.value = [colors.bg.r, colors.bg.g, colors.bg.b]
      uniforms.uGlow.value = [colors.glow.r, colors.glow.g, colors.glow.b]
      uniforms.uLight.value = colors.light
    },
  })
}

export async function mountDayGlow(
  canvas: HTMLCanvasElement,
  options: { reduceMotion: boolean }
): Promise<HeroGlowHandle | null> {
  if (!import.meta.client) return null

  return mountShader({
    canvas,
    fragment: DAY_FRAGMENT,
    reduceMotion: options.reduceMotion,
    // Прозрачный холст: секция не перекрашивает фон страницы, а кладёт на него
    // свет, поэтому ни шва, ни тёмной рамки по краям полосы не будет.
    alpha: true,
    pauseWhenHidden: true,
    uniforms: {
      uResolution: { value: null },
      uTime: { value: 0 },
      uA: { value: [0, 0, 0] },
      uB: { value: [0, 0, 0] },
      uC: { value: [0, 0, 0] },
      uAmount: { value: 1 },
      uLight: { value: 0 },
    },
    sync(uniforms) {
      const colors = dayPalette()
      uniforms.uA.value = [colors.a.r, colors.a.g, colors.a.b]
      uniforms.uB.value = [colors.b.r, colors.b.g, colors.b.b]
      uniforms.uC.value = [colors.c.r, colors.c.g, colors.c.b]
      uniforms.uAmount.value = colors.amount
      uniforms.uLight.value = colors.light
    },
  })
}

// Герой агента: вертикальный градиент референса (розовый → слива → тёмный
// индиго) с медленным дрейфом и мягким ореолом. Цвета читаются из палитры
// `_agent.scss`, поэтому тема не пересоздаёт контекст.
const AGENT_FRAGMENT = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uGlow;

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float drift = sin(uTime * 0.18) * 0.03;
  // gl_FragCoord.y = 0 — низ вьюпорта, поэтому «верх» градиента — это 1 - uv.y.
  vec2 p = vec2(uv.x + drift * (uv.y - 0.5), 1.0 - uv.y);

  vec3 color = mix(uTop, uMid, smoothstep(0.25, 0.75, p.y));
  color = mix(color, uLow, smoothstep(0.62, 1.0, p.y));

  float dx = p.x - 0.3;
  float dy = p.y - 0.22;
  float halo = exp(-dx * dx * 2.9 - dy * dy * 5.8);
  color += uGlow * halo * 0.22;

  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color += grain * 0.012;

  gl_FragColor = vec4(color, 1.0);
}
`

function agentPalette(): { top: Rgb; mid: Rgb; low: Rgb; glow: Rgb } {
  const styles = getComputedStyle(document.documentElement)
  const top = parseColor(styles.getPropertyValue('--agent-hero-top')) ?? {
    r: 0.77,
    g: 0.32,
    b: 0.59,
  }
  const mid = parseColor(styles.getPropertyValue('--agent-hero-mid')) ?? {
    r: 0.34,
    g: 0.12,
    b: 0.38,
  }
  const low = parseColor(styles.getPropertyValue('--agent-hero-low')) ?? {
    r: 0.15,
    g: 0.03,
    b: 0.12,
  }
  return { top, mid, low, glow: mix(top, { r: 1, g: 1, b: 1 }, 0.6) }
}

export async function mountAgentGlow(
  canvas: HTMLCanvasElement,
  options: { reduceMotion: boolean }
): Promise<HeroGlowHandle | null> {
  if (!import.meta.client) return null

  return mountShader({
    canvas,
    fragment: AGENT_FRAGMENT,
    reduceMotion: options.reduceMotion,
    alpha: false,
    pauseWhenHidden: true,
    uniforms: {
      uResolution: { value: null },
      uTime: { value: 0 },
      uTop: { value: [0, 0, 0] },
      uMid: { value: [0, 0, 0] },
      uLow: { value: [0, 0, 0] },
      uGlow: { value: [0, 0, 0] },
    },
    sync(uniforms) {
      const colors = agentPalette()
      uniforms.uTop.value = [colors.top.r, colors.top.g, colors.top.b]
      uniforms.uMid.value = [colors.mid.r, colors.mid.g, colors.mid.b]
      uniforms.uLow.value = [colors.low.r, colors.low.g, colors.low.b]
      uniforms.uGlow.value = [colors.glow.r, colors.glow.g, colors.glow.b]
    },
  })
}
