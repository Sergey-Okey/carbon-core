<template>
  <div class="header-user-menu">
    <button
      ref="triggerRef"
      class="profile-btn"
      type="button"
      aria-label="Открыть меню профиля"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click.stop="emit('toggle')"
    >
      <span v-if="avatar" class="avatar-small">
        <img :src="avatar" alt="" />
      </span>
      <UserCircle v-else :size="20" />
    </button>

    <Teleport to="body">
      <Transition name="sheet-backdrop">
        <button
          v-if="open"
          type="button"
          class="sheet-backdrop"
          aria-label="Закрыть меню профиля"
          @click="emit('toggle')"
        />
      </Transition>

      <Transition name="profile-panel">
        <section
          v-if="open"
          ref="panelRef"
          class="profile-panel"
          role="dialog"
          aria-label="Меню профиля"
          @click.stop
          @keydown.esc.prevent="closeAndRestoreFocus"
        >
          <div class="sheet-handle" aria-hidden="true" />
          <header class="panel-head">
            <h3>Профиль</h3>
          </header>
          <div class="panel-actions">
            <AppButton type="button" variant="ghost" @click="emit('open-profile')">
              <UserCircle :size="16" />
              Профиль
            </AppButton>
            <AppButton type="button" variant="danger" @click="emit('logout')">
              <LogOut :size="16" />
              Выйти
            </AppButton>
          </div>
        </section>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import LogOut from 'lucide-vue-next/dist/esm/icons/log-out.js'
import UserCircle from 'lucide-vue-next/dist/esm/icons/circle-user.js'

const props = defineProps<{
  open: boolean
  avatar?: string
}>()

const emit = defineEmits<{
  (e: 'toggle'): void
  (e: 'open-profile'): void
  (e: 'logout'): void
}>()

const panelRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)

function closeAndRestoreFocus() {
  emit('toggle')
  nextTick(() => triggerRef.value?.focus())
}

function isMobileViewport() {
  return import.meta.client && window.matchMedia('(max-width: 767px)').matches
}

function syncBodyLock(locked: boolean) {
  if (!import.meta.client) return
  document.body.style.overflow = locked && isMobileViewport() ? 'hidden' : ''
}

watch(
  () => props.open,
  (open) => {
    syncBodyLock(open)
  }
)

onBeforeUnmount(() => {
  syncBodyLock(false)
})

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
  width: var(--control-icon-size);
  height: var(--control-icon-size);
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
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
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

.sheet-handle {
  display: none;
}

.panel-head {
  display: none;
}

.profile-panel {
  @include glass;
  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  inline-size: min(220px, calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  padding: var(--space-2);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-text-primary);
  box-shadow: none;
}

.panel-actions {
  display: grid;
  gap: var(--space-1);
  width: 100%;

  :deep(.app-button) {
    justify-content: flex-start;
    width: 100%;
    min-height: var(--space-11);
  }
}

.profile-panel-enter-active,
.profile-panel-leave-active,
.sheet-backdrop-enter-active,
.sheet-backdrop-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}

.profile-panel-enter-from,
.profile-panel-leave-to {
  opacity: 0;
  transform: translateY(-18px);
}

.sheet-backdrop-enter-from,
.sheet-backdrop-leave-to {
  opacity: 0;
}

@include mobile {
  .sheet-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-modal) - 1);
    margin: 0;
    padding: 0;
    border: none;
    background: color-mix(in srgb, var(--color-bg) 48%, transparent);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .sheet-handle {
    display: none;
  }

  .panel-head {
    display: none;
  }

  .profile-panel {
    inset-block-start: calc(
      env(safe-area-inset-top, 0px) + var(--space-2) + var(--space-11) + var(--space-2) +
        var(--space-2)
    );
    inset-block-end: auto;
    inset-inline-start: max(var(--space-3), env(safe-area-inset-left, 0px));
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    z-index: var(--z-modal);
    inline-size: auto;
    max-inline-size: none;
    padding: var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    background: transparent;
    -webkit-backdrop-filter: var(--glass-strong-filter);
    backdrop-filter: var(--glass-strong-filter);
    box-shadow: none !important;
    filter: none;
  }

  .panel-actions {
    gap: var(--space-2);
    padding: 0;
  }
}
</style>
