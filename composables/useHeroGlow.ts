import type { Mesh, Program, Renderer, Vec2 } from 'ogl'

type Rgb = { r: number; g: number; b: number }

export interface HeroGlowHandle {
  setProgress: (value: number) => void
  dispose: () => void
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

function palette(): { bg: Rgb; glow: Rgb; light: number } {
  const styles = getComputedStyle(document.documentElement)
  const light = document.documentElement.classList.contains('light-theme')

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

export async function mountHeroGlow(
  canvas: HTMLCanvasElement,
  options: { reduceMotion: boolean }
): Promise<HeroGlowHandle | null> {
  if (!import.meta.client) return null

  let renderer!: Renderer
  let program!: Program
  let scene!: Mesh
  let resolution!: Vec2

  try {
    const { Renderer, Program, Mesh, Triangle, Vec2 } = await import('ogl')

    renderer = new Renderer({
      canvas,
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'low-power',
    })

    const gl = renderer.gl
    resolution = new Vec2(1, 1)

    program = new Program(gl, {
      vertex: VERTEX,
      fragment: FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uResolution: { value: resolution },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uBg: { value: [0, 0, 0] },
        uGlow: { value: [0, 0, 0] },
        uLight: { value: 0 },
      },
    })

    scene = new Mesh(gl, { geometry: new Triangle(gl), program })

    const applyPalette = (): void => {
      const colors = palette()
      program.uniforms.uBg.value = [colors.bg.r, colors.bg.g, colors.bg.b]
      program.uniforms.uGlow.value = [colors.glow.r, colors.glow.g, colors.glow.b]
      program.uniforms.uLight.value = colors.light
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

    const loop = (now: number): void => {
      const delta = Math.min(0.05, (now - last) / 1000)
      last = now
      progress += (target - progress) * (1 - Math.exp(-delta * 7))
      program.uniforms.uProgress.value = progress
      program.uniforms.uTime.value = (now - start) / 1000
      draw()
      frame = requestAnimationFrame(loop)
    }

    if (!options.reduceMotion) {
      frame = requestAnimationFrame(loop)
    } else {
      draw()
    }

    const themeObserver = new MutationObserver(() => {
      applyPalette()
      if (options.reduceMotion) draw()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })

    canvas.classList.add('is-ready')

    return {
      setProgress(value: number) {
        target = Math.min(1, Math.max(0, value))
        if (options.reduceMotion) {
          progress = target
          program.uniforms.uProgress.value = target
          draw()
        }
      },
      dispose() {
        cancelAnimationFrame(frame)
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
