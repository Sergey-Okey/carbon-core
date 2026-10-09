<template>
  <div class="onboarding">
    <header class="onboarding-header">
      <div class="header-inner">
        <div class="logo-group">
          <NuxtLink to="/" class="logo-link">
            <span class="logo">COF</span>
          </NuxtLink>
        </div>

        <nav class="step-nav" role="tablist" aria-label="Этапы онбординга">
          <button
            v-for="step in 7"
            :key="step"
            :aria-selected="currentStep === step"
            :aria-label="`Шаг ${step} из 7`"
            :class="{
              'step-dot': true,
              'is-active': currentStep === step,
              'is-complete': currentStep > step,
            }"
            @click="goToStep(step)"
            type="button"
            tabindex="0"
          />
        </nav>

        <div class="header-actions">
          <ThemeToggleButton />
          <button
            class="skip-btn"
            type="button"
            aria-label="Пропустить онбординг"
            @click="finishOnboarding"
          >
            Пропустить
            <ChevronRight :size="16" class="chevron" />
          </button>
        </div>
      </div>
    </header>

    <main class="onboarding-main">
      <div class="scene-wrapper">
        <canvas
          ref="sceneCanvas"
          class="scene-canvas"
          aria-hidden="true"
        />
        <div class="scene-progress">
          <div
            v-for="step in 7"
            :key="step"
            :class="{ active: currentStep >= step }"
            class="scene-progress__dot"
          />
        </div>
      </div>

      <div class="content-panel">
        <div
          v-for="(scene, index) in scenes"
          :key="scene.id"
          :data-step="scene.id"
           :class="{ visible: currentStep === scene.id }"
           class="scene-section"
        >
          <div class="scene-labels">
            <div class="section-label">{{ scene.id }}</div>
          </div>
          <div class="scene-title">
            <span class="line">{{ scene.title }}</span>
            <span class="line">{{ scene.subtitle }}</span>
          </div>
          <p class="scene-description">{{ scene.description }}</p>

          <div class="scene-actions">
            <button
              v-if="scene.id < 7"
              class="cta-button cta-button--secondary"
              type="button"
              @click="goToStep(scene.id + 1)"
            >
              {{ scene.id < 7 ? 'Далее' : 'Начать' }}
            </button>
            <button
              v-if="scene.id === 7"
              class="cta-button"
              type="button"
              @click="finishOnboarding"
            >
              {{ scene.cta }}
              <ArrowRight :size="20" class="btn-icon" />
            </button>
          </div>
        </div>
      </div>
    </main>

    <footer class="onboarding-footer">
      <div class="footer-progress">
        <span class="progress-text">Шаг {{ currentStep }} из 7</span>
        <div class="progress-bar">
          <div
            class="progress-fill"
            :style="{ width: `${(currentStep / 7) * 100}%` }"
          />
        </div>
      </div>
      <div class="footer-hint">
        Используйте колесо мыши или PgUp/PgDn для навигации
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ChevronRight, ArrowRight } from '~/utils/icons'
import { useScene, SCENE_STEPS, type SceneStep } from '@/composables/useScene'

const onboardingStore = useOnboardingStore()
const authStore = useAuthStore()
const router = useRouter()

const sceneCanvas = ref<HTMLCanvasElement | null>(null)
const currentStep = ref(1)
const scenes = ref<SceneStep[]>(SCENE_STEPS)
const sceneManager = ref<{
  setScene: (n: number) => void
  setMouse: (x: number, y: number) => void
  resize: () => void
  destroy: () => void
} | null>(null)
let scrollAnimation: gsap.core.Timeline | null = null

function goToStep(step: number) {
  currentStep.value = step
  sceneManager.value?.setScene(step)
}

function updateSceneFromScroll() {
  const panel = document.querySelector('.content-panel')
  if (!panel) return

  const panelRect = panel.getBoundingClientRect()
  const scrollProgress = Math.max(0, Math.min(1, -panelRect.top / (panelRect.height - window.innerHeight)))
  const step = Math.min(7, Math.max(1, Math.ceil(scrollProgress * 7)))

  if (step !== currentStep.value) {
    currentStep.value = step
    sceneManager.value?.setScene(step)
  }
}

function handleMouseMove(e: MouseEvent) {
  const x = (e.clientX / window.innerWidth) * 2 - 1
  const y = (e.clientY / window.innerHeight) * 2 - 1
  sceneManager.value?.setMouse(x * 0.5, y * 0.5)
}

function finishOnboarding() {
  onboardingStore.markAsSeen()
  router.push(authStore.isAuthenticated ? '/' : '/register')
}

onMounted(() => {
  if (!sceneCanvas.value) return

  sceneManager.value = useScene(sceneCanvas.value, () => {})

  gsap.registerPlugin(ScrollTrigger)

  const panel = document.querySelector('.content-panel')
  if (!panel) return

  scrollAnimation = gsap.timeline({
    scrollTrigger: {
      trigger: panel,
      start: 'top top',
      end: 'bottom top',
      scrub: true,
      onUpdate: updateSceneFromScroll,
    }
  })

  document.addEventListener('mousemove', handleMouseMove, { passive: true })
  window.addEventListener('resize', () => sceneManager.value?.resize())
})

onBeforeUnmount(() => {
  scrollAnimation?.kill()
  document.removeEventListener('mousemove', handleMouseMove)
  sceneManager.value?.destroy()
})

watch(currentStep, (step) => {
  sceneManager.value?.setScene(step)
})
</script>

<style scoped lang="scss">
.onboarding {
  position: fixed;
  inset: 0;
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: 'Manrope', sans-serif;
  overflow: hidden;
  isolation: isolate;
}

.onboarding-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: var(--space-12);
  padding: max(var(--panel-padding), env(safe-area-inset-top, 0px)) var(--space-5);
  transition:
    padding var(--duration-fast) var(--ease-standard),
    background var(--duration-fast) var(--ease-standard);
  pointer-events: none;

  .header-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    max-width: var(--space-28);
    margin: 0 auto;
  }
}

.logo-link {
  color: var(--color-accent);
  text-decoration: none;
}

.logo {
  font-family: 'Space Grotesk', sans-serif;
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  letter-spacing: -0.02em;
}

.step-nav {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  pointer-events: auto;
}

.step-dot {
  width: var(--space-1_5);
  height: var(--space-1_5);
  border-radius: var(--radius-full);
  border: 1px solid var(--ui-border-color);
  background: transparent;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);

  &.is-active {
    background: var(--color-accent);
    border-color: var(--color-accent);
    transform: scale(1.2);
  }

  &.is-complete {
    background: var(--color-success);
    border-color: var(--color-success);
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  pointer-events: auto;
}

.skip-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  cursor: pointer;
  transition:
    border-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);

  &:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .chevron {
    transition: transform var(--duration-fast) var(--ease-standard);
  }
}

.onboarding-main {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-10);
  padding: var(--space-16) var(--space-10) var(--space-16);
  min-height: 100dvh;

  @include tablet {
    grid-template-columns: 0.8fr 1.2fr;
    gap: var(--space-8);
    padding: var(--space-14) var(--space-6) var(--space-14);
  }

  @include mobile {
    grid-template-columns: 1fr;
    padding: var(--space-12) var(--space-5) var(--space-10);
  }
}

.scene-wrapper {
  position: relative;
  width: 100%;
  max-width: 480px;
  margin: 0 auto;
  padding: var(--space-5);

  @include mobile {
    display: none;
  }
}

.scene-canvas {
  width: 100%;
  height: 520px;
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--color-surface-1) 8%, transparent);
  border: var(--ui-border);
  box-shadow:
    inset 0 0 60px color-mix(in srgb, var(--color-accent) 4%, transparent),
    0 0 80px color-mix(in srgb, var(--color-accent) 6%, transparent);
  backdrop-filter: blur(var(--space-1));
  -webkit-backdrop-filter: blur(var(--space-1));
}

.scene-progress {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-1_5);
  padding: var(--space-1_5);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-bg) 60%, transparent);
  border: var(--ui-border);
  pointer-events: none;

  &__dot {
    width: 3px;
    height: 18px;
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-text-secondary) 16%, transparent);
    transition: background-color var(--duration-fast) var(--ease-standard);

    &.active {
      background: var(--color-accent);
    }
  }
}

.content-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-12);
  padding: var(--space-6) 0;
}

.scene-section {
  opacity: 0;
  transform: translateY(24px);
  transition:
    opacity var(--duration-normal) var(--ease-standard),
    transform var(--duration-normal) var(--ease-standard);

  &.visible {
    opacity: 1;
    transform: translateY(0);
  }
}

.section-label {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-text-secondary);
}

.scene-title {
  font-family: 'Space Grotesk', sans-serif;
  font-size: clamp(2.2rem, 5vw, 3.4rem);
  font-weight: var(--weight-bold);
  line-height: 1.08;
  letter-spacing: -0.02em;
  margin: var(--space-3) 0;

  .line {
    display: block;
  }
}

.scene-description {
  font-family: 'Inter', sans-serif;
  font-size: clamp(1rem, 2.5vw, 1.15rem);
  line-height: 1.65;
  color: var(--color-text-secondary);
  max-width: 62ch;
  margin-bottom: var(--space-8);
}

.scene-actions {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: center;
}

.cta-button {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-7);
  border: none;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  color: var(--color-bg);
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  cursor: pointer;
  transition:
    background var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-accent) 92%, var(--color-bg));
    transform: translateY(-1px);
  }

  .btn-icon {
    transition: transform var(--duration-fast) var(--ease-standard);
  }

  &--secondary {
    background: transparent;
    border: var(--ui-border);
    color: var(--color-text-primary);

    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    }
  }
}

.onboarding-footer {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  padding: max(var(--space-5), env(safe-area-inset-bottom, 0px)) var(--space-5);
  pointer-events: none;

  .footer-progress {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    max-width: var(--space-28);
    margin: 0 auto;
  }
}

.progress-text {
  font-family: 'Manrope', sans-serif;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.progress-bar {
  flex: 1;
  height: 2px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-secondary) 12%, transparent);
  overflow: hidden;

  .progress-fill {
    height: 100%;
    width: 0%;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    transition: width var(--duration-normal) var(--ease-standard);
  }
}

.footer-hint {
  margin-top: var(--space-2);
  font-family: 'Inter', sans-serif;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-align: center;
  opacity: 0.7;
}

@media (max-width: 767px) {
  .onboarding-header {
    padding: max(var(--space-2), env(safe-area-inset-top, 0px)) var(--space-3);
  }

  .step-nav {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .header-actions {
    gap: var(--space-2);
  }

  .scene-wrapper {
    display: none;
  }

  .onboarding-main {
    padding: var(--space-14) var(--space-4) var(--space-12);
  }

  .scene-title {
    font-size: clamp(1.8rem, 8vw, 2.4rem);
  }
}
</style>
