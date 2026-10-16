interface DeviceSpec {
  padding: string
  radius: string
  border: string
  shadow: string
  screenRadius: string
  aspect: string
  hasNotch: boolean
  hasBase: boolean
}

const DEVICES: Record<string, DeviceSpec> = {
  laptop: {
    padding: '10px',
    radius: '18px',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    shadow: '0 30px 80px -24px rgba(0, 0, 0, 0.85)',
    screenRadius: '10px',
    aspect: '16 / 10',
    hasNotch: false,
    hasBase: true,
  },
  phone: {
    padding: '8px',
    radius: '36px',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    shadow: '0 30px 60px -20px rgba(0, 0, 0, 0.9)',
    screenRadius: '28px',
    aspect: '9 / 19',
    hasNotch: true,
    hasBase: false,
  },
  tablet: {
    padding: '12px',
    radius: '24px',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    shadow: '0 24px 60px -20px rgba(0, 0, 0, 0.85)',
    screenRadius: '16px',
    aspect: '4 / 3',
    hasNotch: false,
    hasBase: false,
  },
}

const STYLE = `
  :host {
    display: block;
    width: 100%;
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  .frame {
    position: relative;
    padding: var(--dm-padding);
    border-radius: var(--dm-radius);
    background: linear-gradient(180deg, #23232b 0%, #101018 100%);
    border: var(--dm-border);
    box-shadow: var(--dm-shadow);
  }

  .screen {
    position: relative;
    width: 100%;
    aspect-ratio: var(--dm-aspect);
    border-radius: var(--dm-screen-radius);
    background: #0e0e13;
    overflow: hidden;
  }

  slot {
    display: contents;
  }

  ::slotted(*) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .notch {
    position: absolute;
    top: 10px;
    left: 50%;
    width: 44%;
    height: 16px;
    border-radius: 999px;
    background: #05050a;
    transform: translateX(-50%);
    z-index: 3;
    pointer-events: none;
  }

  .base {
    display: block;
    width: 108%;
    height: 14px;
    margin: 0 -4%;
    border-radius: 0 0 14px 14px;
    background: linear-gradient(180deg, #2a2a33 0%, #15151c 100%);
    box-shadow: 0 22px 40px -18px rgba(0, 0, 0, 0.8);
  }
`

class DeviceMockupElement extends HTMLElement {
  private readonly root: ShadowRoot

  static get observedAttributes(): readonly string[] {
    return ['device'] as const
  }

  constructor() {
    super()
    this.root = this.attachShadow({ mode: 'open' })
  }

  connectedCallback(): void {
    this.render()
  }

  attributeChangedCallback(): void {
    this.render()
  }

  private render(): void {
    const key = (this.getAttribute('device') ?? 'laptop').toLowerCase()
    const spec = DEVICES[key] ?? DEVICES.laptop

    const style = document.createElement('style')
    style.textContent = STYLE

    const frame = document.createElement('div')
    frame.className = 'frame'
    frame.style.setProperty('--dm-padding', spec.padding)
    frame.style.setProperty('--dm-radius', spec.radius)
    frame.style.setProperty('--dm-border', spec.border)
    frame.style.setProperty('--dm-shadow', spec.shadow)
    frame.style.setProperty('--dm-screen-radius', spec.screenRadius)
    frame.style.setProperty('--dm-aspect', spec.aspect)

    const screen = document.createElement('div')
    screen.className = 'screen'

    const slot = document.createElement('slot')
    screen.appendChild(slot)

    if (spec.hasNotch) {
      const notch = document.createElement('span')
      notch.className = 'notch'
      screen.appendChild(notch)
    }

    frame.appendChild(screen)

    if (spec.hasBase) {
      const base = document.createElement('span')
      base.className = 'base'
      frame.appendChild(base)
    }

    this.root.replaceChildren(style, frame)
  }
}

export default defineNuxtPlugin({
  name: 'device-mockup',
  enforce: 'pre',
  setup() {
    if (typeof window === 'undefined') {
      return
    }

    if (customElements.get('device-mockup')) {
      return
    }

    customElements.define('device-mockup', DeviceMockupElement)
  },
})