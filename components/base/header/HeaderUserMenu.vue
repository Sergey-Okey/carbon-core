<template>
  <div class="header-user-menu">
    <button
      ref="triggerRef"
      class="profile-btn" data-tour="header-profile"
      type="button"
      aria-label="Открыть меню профиля"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click.stop="emit('toggle')"
      @keydown.esc="handleTriggerEscape"
    >
      <span v-if="avatar" class="avatar-small">
        <img :src="avatar" alt="" />
      </span>
      <PhUserCircle v-else :size="20" weight="fill" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <Transition name="sheet-backdrop">
        <button
          v-if="open"
          type="button"
          class="sheet-backdrop"
          aria-label="Закрыть меню профиля"
          tabindex="-1"
          @click="closeAndRestoreFocus"
        />
      </Transition>

      <Transition name="profile-panel">
        <section
          v-if="open"
          ref="panelRef"
          class="profile-panel"
          role="dialog"
          tabindex="-1"
          :aria-modal="isMobileViewport() || undefined"
          aria-label="Меню профиля"
          @click.stop
          @keydown.esc.stop.prevent="closeAndRestoreFocus"
          @keydown.tab="keepMobileFocus"
        >
          <header class="profile-identity">
            <span class="profile-identity__avatar" aria-hidden="true">
              <img v-if="avatar" :src="avatar" alt="" />
              <PhUserCircle v-else :size="28" weight="fill" />
            </span>
            <div class="profile-identity__copy">
              <strong>{{ name || 'COF' }}</strong>
              <span>Аккаунт COF</span>
            </div>
          </header>
          <div class="panel-actions">
            <AppButton type="button" variant="ghost" size="sm" data-tour="profile-account"
              :aria-current="profileActive ? 'page' : undefined" @click="emit('open-profile')">
              <PhUserCircle :size="18" weight="fill" aria-hidden="true" /> Профиль
            </AppButton>
            <AppButton type="button" variant="ghost" size="sm" data-tour="header-timi" @click="emit('open-timi')">
              <TimiAvatar :size="18" aria-hidden="true" /> Тими
            </AppButton>
            <AppButton type="button" variant="ghost" size="sm" data-tour="profile-settings"
              :aria-current="settingsActive ? 'page' : undefined" @click="emit('open-settings')">
              <PhGearSix :size="18" weight="fill" aria-hidden="true" /> Настройки
            </AppButton>
          </div>
          <div class="profile-logout">
            <AppButton type="button" variant="danger" size="sm" @click="emit('logout')">
              <PhSignOut :size="18" weight="fill" aria-hidden="true" /> Выйти
            </AppButton>
          </div>
        </section>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'
import { useMediaQuery } from '@vueuse/core'
import { PhGearSix, PhSignOut, PhUserCircle } from '@phosphor-icons/vue'

const props = defineProps<{
  open: boolean
  avatar?: string
  name?: string
  profileActive?: boolean
  settingsActive?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle'): void
  (e: 'open-profile'): void
  (e: 'open-timi'): void
  (e: 'open-settings'): void
  (e: 'logout'): void
}>()

const mobile = useMediaQuery(MOBILE_VIEWPORT_MEDIA)
const panelRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)

function closeAndRestoreFocus() {
  emit('toggle')
  nextTick(() => triggerRef.value?.focus())
}

function handleTriggerEscape(event: KeyboardEvent) {
  if (!props.open) return
  event.preventDefault()
  event.stopPropagation()
  closeAndRestoreFocus()
}

function keepMobileFocus(event: KeyboardEvent) {
  if (!panelRef.value) return
  const controls = panelRef.value.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (!first || !last) return
  if (!event.shiftKey && document.activeElement === panelRef.value) {
    event.preventDefault()
    first.focus()
  } else if (isMobileViewport() && event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.value)) {
    event.preventDefault()
    last.focus()
  } else if (isMobileViewport() && !event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function isMobileViewport() {
  return mobile.value
}

watch(
  () => props.open,
  (open) => {
    if (open) nextTick(() => {
      if (props.open) panelRef.value?.focus({ preventScroll: true })
    })
  },
  { immediate: true, flush: 'post' }
)

defineExpose({ panelRef })
</script>

<style scoped lang="scss">
.header-user-menu {
  display: inline-flex;
}

.profile-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--header-control-size);
  height: var(--header-control-size);
  padding: 0;
  overflow: hidden;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--header-icon, var(--color-text-primary));
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--header-icon, var(--color-text-primary));
    }
  }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: 2px;
  }

  @include mobile {
    width: var(--space-11);
    height: var(--space-11);
    min-width: var(--touch-target);
    min-height: var(--touch-target);
  }
}

.avatar-small {
  width: var(--space-6);
  height: var(--space-6);
  flex-shrink: 0;
  overflow: hidden;
  border-radius: var(--radius-full);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.sheet-backdrop {
  display: none;
}

.profile-panel {
  @include ui-overlay-surface;
  --ui-matte-filter: var(--header-sheet-filter);
  position: fixed;
  inset-block-start: var(--header-sheet-offset);
  inset-inline-end: var(--popover-safe-right);
  z-index: var(--z-dropdown);
  inline-size: min(280px, calc(100dvw - var(--popover-safe-left) - var(--popover-safe-right)));
  max-block-size: max(0px, calc(100dvh - var(--header-sheet-offset) - var(--popover-safe-bottom)));
  padding: var(--space-3);
  overflow-y: auto;
  overscroll-behavior: contain;
  @include hide-scrollbar;
}
.profile-identity {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-1) var(--space-3);
  min-inline-size: 0;
}
.profile-identity__avatar {
  display: grid;
  place-items: center;
  inline-size: var(--space-12);
  block-size: var(--space-12);
  flex: none;
  border-radius: var(--radius-full);
  overflow: hidden;
  color: var(--color-text-secondary);
  background: var(--color-surface-2);
  img { inline-size: 100%; block-size: 100%; object-fit: cover; }
}
.profile-identity__copy {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
  strong { @include text-ellipsis; font-size: var(--text-md); font-weight: var(--weight-semibold); }
  span { font-size: var(--text-xs); color: var(--color-text-secondary); }
}
.panel-actions, .profile-logout {
  display: grid;
  gap: var(--space-1);
  width: 100%;
  :deep(.app-button) {
    justify-content: flex-start;
    width: 100%;
    min-height: var(--control-height-sm);
    &:is([aria-current='page']) { background: var(--color-surface-2); color: var(--color-text-primary); }
  }
}
.profile-logout {
  margin-block-start: var(--space-2);
  padding-block-start: var(--space-2);
  border-block-start: var(--ui-border);
}
@include ui-surface-motion(profile-panel, 0 calc(-1 * var(--motion-offset-popover)));
@include ui-scrim-motion(sheet-backdrop);

@include mobile {
  .sheet-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-modal) - 1);
    margin: 0;
    padding: 0;
    border: none;
    background: var(--header-sheet-scrim);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .profile-panel {
    --ui-motion-offset: 0 calc(-1 * var(--motion-offset-sheet));
    inset-inline: var(--popover-safe-left) var(--popover-safe-right);
    z-index: var(--z-modal);
    inline-size: auto;
    max-inline-size: none;
    transform-origin: top center;
  }
}
</style>
