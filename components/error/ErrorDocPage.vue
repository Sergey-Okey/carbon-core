<template>
  <main class="error-page" :data-code="String(code)">
    <div class="error-page__bg" aria-hidden="true">
      <div class="error-page__pattern" />
      <div class="error-page__glow" />
      <div class="error-page__sticker">
        <svg viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g v-if="sticker === 'couch'" class="sticker-art">
            <rect x="18" y="78" width="124" height="42" rx="14" />
            <rect x="28" y="58" width="44" height="28" rx="10" />
            <rect x="88" y="58" width="44" height="28" rx="10" />
            <circle cx="40" cy="128" r="8" />
            <circle cx="120" cy="128" r="8" />
            <path d="M52 70c8-14 24-14 32 0" stroke-width="4" stroke-linecap="round" />
            <circle cx="80" cy="42" r="10" />
          </g>
          <g v-else-if="sticker === 'door'" class="sticker-art">
            <rect x="42" y="24" width="76" height="112" rx="12" />
            <circle cx="98" cy="82" r="6" />
            <path d="M54 40h52M54 56h40" stroke-width="4" stroke-linecap="round" />
            <path d="M70 136v8M90 136v8" stroke-width="6" stroke-linecap="round" />
          </g>
          <g v-else-if="sticker === 'coffee'" class="sticker-art">
            <path d="M44 58h64v48a22 22 0 0 1-22 22H66a22 22 0 0 1-22-22V58z" />
            <path d="M108 70h14a16 16 0 0 1 0 32h-14" stroke-width="6" />
            <path d="M62 42c4 8 4 14 0 22M78 40c4 8 4 16 0 24M94 42c4 8 4 14 0 22" stroke-width="4" stroke-linecap="round" />
            <rect x="52" y="128" width="56" height="10" rx="5" />
          </g>
          <g v-else-if="sticker === 'pause'" class="sticker-art">
            <circle cx="80" cy="80" r="54" />
            <rect x="58" y="52" width="16" height="56" rx="6" />
            <rect x="86" y="52" width="16" height="56" rx="6" />
          </g>
          <g v-else-if="sticker === 'shield'" class="sticker-art">
            <path d="M80 22l48 18v34c0 30-20 52-48 64-28-12-48-34-48-64V40l48-18z" />
            <path d="M58 82l16 16 30-34" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
          </g>
          <g v-else class="sticker-art">
            <circle cx="80" cy="80" r="50" />
            <path d="M55 72h14M91 72h14" stroke-width="8" stroke-linecap="round" />
            <path d="M58 104c10 10 34 10 44 0" stroke-width="8" stroke-linecap="round" />
            <circle cx="48" cy="40" r="8" />
            <circle cx="112" cy="40" r="8" />
          </g>
        </svg>
      </div>
    </div>

    <div class="error-shell">
      <NuxtLink class="brand" to="/" @click.prevent="goHome">
        <img src="/favicon.svg" alt="" aria-hidden="true" />
        <span>COF Board</span>
      </NuxtLink>

      <section class="error-center">
        <span class="eyebrow">{{ eyebrow }}</span>
        <p class="error-code" aria-hidden="true">{{ code }}</p>
        <h1>{{ title }}</h1>
        <p class="description">{{ description }}</p>
        <p v-if="joke" class="joke">{{ joke }}</p>

        <div class="actions">
          <AppButton variant="primary" @click="handlePrimaryAction">
            <RefreshCw v-if="primaryAction === 'reload'" :size="17" aria-hidden="true" />
            <LogIn v-else-if="primaryAction === 'login'" :size="17" aria-hidden="true" />
            <Home v-else :size="17" aria-hidden="true" />
            {{ primaryLabel }}
          </AppButton>
          <AppButton
            v-if="primaryAction !== 'home'"
            variant="secondary"
            @click="goHome"
          >
            На главную
          </AppButton>
        </div>
      </section>

      <p class="footer-note">Код ошибки: {{ code }}</p>
    </div>
  </main>
</template>

<script setup lang="ts">
import Home from 'lucide-vue-next/dist/esm/icons/house.js'
import LogIn from 'lucide-vue-next/dist/esm/icons/log-in.js'
import RefreshCw from 'lucide-vue-next/dist/esm/icons/refresh-cw.js'

const props = withDefaults(
  defineProps<{
    code: number | string
    eyebrow: string
    title: string
    description: string
    joke: string
    primaryLabel?: string
    primaryAction?: 'home' | 'reload' | 'login'
  }>(),
  {
    primaryLabel: 'На главную',
    primaryAction: 'home',
  }
)

const sticker = computed(() => {
  const code = Number(props.code)
  if (code === 401) return 'door'
  if (code === 403) return 'shield'
  if (code === 404) return 'couch'
  if (code === 429) return 'pause'
  if (code === 503) return 'coffee'
  return 'face'
})

function goTo(path: '/' | '/auth?mode=login') {
  if (typeof window === 'undefined') return
  const err = useError()
  if (err.value) {
    clearError({ redirect: path })
    return
  }
  window.location.assign(path)
}

function goHome() {
  goTo('/')
}

function handlePrimaryAction() {
  if (props.primaryAction === 'reload') {
    window.location.reload()
    return
  }

  if (props.primaryAction === 'login') {
    goTo('/auth?mode=login')
    return
  }
  goHome()
}
</script>

<style scoped lang="scss">
.error-page {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  width: 100%;
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
}

.error-page__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.error-page__pattern {
  position: absolute;
  inset: 0;
  opacity: 0.45;
  background-image:
    radial-gradient(
      circle at 1px 1px,
      color-mix(in srgb, var(--color-text-primary) 18%, transparent) 1px,
      transparent 0
    ),
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--color-text-primary) 4%, transparent) 0%,
      transparent 42%,
      color-mix(in srgb, var(--color-text-primary) 5%, transparent) 100%
    );
  background-size: var(--space-5) var(--space-5), 100% 100%;
}

.error-page__glow {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: min(72vh, 720px);
  background: radial-gradient(
    ellipse 82% 100% at 50% 100%,
    color-mix(in srgb, var(--color-glow) 32%, transparent) 0%,
    color-mix(in srgb, var(--color-glow-deep) 24%, transparent) 38%,
    color-mix(in srgb, var(--color-glow-soft) 12%, transparent) 66%,
    transparent 100%
  );
  mask-image: linear-gradient(to top, black 0%, black 26%, transparent 100%);
  -webkit-mask-image: linear-gradient(to top, black 0%, black 26%, transparent 100%);
}

.error-page__sticker {
  position: absolute;
  right: max(var(--space-4), 4vw);
  bottom: max(var(--space-4), 6vh);
  width: min(48vw, 320px);
  aspect-ratio: 1;
  opacity: 0.22;
  color: var(--color-text-primary);
  transform: rotate(-8deg);

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .sticker-art {
    fill: none;
    stroke: currentColor;
    stroke-width: 5;
  }

  .sticker-art :is(rect, circle, path) {
    fill: none;
    stroke: currentColor;
  }
}

.error-shell {
  @include glass;
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--panel-gap);
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0;
  padding: max(var(--panel-padding), env(safe-area-inset-top, 0px))
    max(var(--panel-padding), env(safe-area-inset-right, 0px))
    max(var(--panel-padding), env(safe-area-inset-bottom, 0px))
    max(var(--panel-padding), env(safe-area-inset-left, 0px));
  border: none;
  border-radius: 0;
  background: color-mix(in srgb, var(--color-bg) 60%, transparent);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  box-shadow: none;
  color: var(--color-text-primary);

  @media (min-width: 768px) {
    padding: max(var(--space-6), env(safe-area-inset-top, 0px))
      max(var(--space-8), env(safe-area-inset-right, 0px))
      max(var(--space-6), env(safe-area-inset-bottom, 0px))
      max(var(--space-8), env(safe-area-inset-left, 0px));
  }
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: min(100%, 40ch);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  letter-spacing: 0.04em;
  text-decoration: none;
  text-transform: uppercase;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  img {
    flex: 0 0 auto;
    width: var(--space-7);
    height: var(--space-7);
  }
}

.error-center {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: var(--space-3);
  width: 100%;
  max-width: 42rem;
  min-width: 0;
  margin-inline: auto;
  text-align: center;
}

.eyebrow {
  overflow: hidden;
  color: var(--color-text-muted);
  font-family: var(--font-sans);
  font-size: var(--caption-size);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.08em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
  min-width: 0;
  max-width: 100%;
}

.error-code {
  margin: 0;
  color: color-mix(in srgb, var(--color-glow-soft) 24%, var(--color-text-primary));
  font-family: var(--font-sans);
  font-size: clamp(7rem, 24vw, 15rem);
  font-weight: var(--weight-bold);
  line-height: var(--leading-none);
  letter-spacing: -0.06em;
  user-select: none;
}

h1 {
  margin: 0;
  max-width: 30ch;
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: clamp(var(--text-xl), 4vw, var(--heading-1-size));
  font-weight: var(--heading-1-weight);
  line-height: var(--heading-1-leading);
  letter-spacing: var(--heading-1-tracking);
}

.description,
.joke {
  margin: 0;
  max-width: 42ch;
  color: var(--color-text-secondary);
  font-family: var(--font-sans);
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.joke {
  color: var(--color-text-muted);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
  width: 100%;
}

.footer-note {
  margin: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-family: var(--font-sans);
  font-size: var(--caption-size);
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  text-align: center;
}

@include mobile {
  .error-page__sticker {
    right: var(--space-3);
    bottom: var(--space-3);
    width: min(56vw, 180px);
    opacity: 0.12;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr;
    max-width: 24rem;

    :deep(.app-button) {
      width: 100%;
    }
  }
}
</style>
