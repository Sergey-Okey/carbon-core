<script setup lang="ts">
import { installStarterPlan, targetStarterBoard } from '~/utils/installStarterPlan'
import { localStarterPlan, sensitiveInput, starterLimits } from '~/utils/starterPlan'
import { trackFunnel } from '~/utils/onboardingFunnel'
import TimiHeroOrb from '~/components/ai/TimiHeroOrb.vue'
import ArrowUp from 'lucide-vue-next/dist/esm/icons/arrow-up.js'

const props = defineProps<{ boardId: string; owner: string; demo: boolean; recording?: boolean }>()
const emit = defineEmits<{ skip: []; begin: []; end: [boardId: string, owner: string]; installed: [boardId: string] }>()
const auth = useAuthStore()
const access = useAccessStore()
const boards = useBranchesStore()
const tasks = useTasksStore()
const settings = useSettingsStore()
const ui = useUIStore()
const timi = useTimi()
const goal = ref('')
const input = ref<HTMLTextAreaElement>()
const busy = ref(false)
const usingTemplate = ref(false)
const finishing = computed(() => busy.value && !usingTemplate.value && timi.phase.value === 'apply')
const error = ref('')
const inputFocused = ref(false)
const goalLength = computed(() => goal.value.trim().length)
const showLimit = computed(() => inputFocused.value || goalLength.value >= starterLimits.goal * 0.8)
const animateOrb = computed(() => settings.animationsEnabled && ui.activeNav === 'board' && !ui.showAiAgent)
let request: AbortController | undefined
let typing: { kill: () => void } | undefined
let disposed = false

function cancel() {
  if (finishing.value && !disposed) return
  request?.abort()
}
onBeforeUnmount(() => {
  disposed = true
  typing?.kill()
  cancel()
})

async function playRecording() {
  if (!import.meta.dev || !props.recording || !props.demo || auth.isAuthenticated || busy.value || goal.value) return
  const { gsap } = await import('gsap')
  if (disposed || !props.recording || goal.value) return
  const phrase = 'Запустить первую версию сайта'
  const state = { chars: 0 }
  typing = gsap.to(state, {
    chars: phrase.length, delay: 1.4, duration: 1.65, ease: 'none',
    onUpdate: () => { goal.value = phrase.slice(0, Math.floor(state.chars)) },
    onComplete: () => { goal.value = phrase; typing = undefined; void start(true) },
  })
}
defineExpose({ playRecording })

function composerKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  if (goalLength.value) void start()
}

async function start(local = false) {
  if (busy.value) return
  const target = goal.value.trim()
  if (target.length > starterLimits.goal) {
    error.value = 'Сократите цель до ' + starterLimits.goal + ' символов.'
    input.value?.focus()
    return
  }
  if (!target || sensitiveInput(target)) {
    error.value = 'Напишите цель одним предложением, без личных данных.'
    input.value?.focus()
    return
  }

  const { boardId, owner, demo } = props
  const matches = () => boardId === props.boardId && demo === access.isDemo &&
    (demo ? owner === 'demo' : auth.isAuthenticated && auth.currentUser?.id === owner) &&
    !!targetStarterBoard(boards, boardId)
  if (!matches()) return
  const controller = new AbortController()
  request = controller
  usingTemplate.value = local || demo
  busy.value = true
  error.value = ''
  emit('begin')
  if (!demo) trackFunnel('goal_entered')
  try {
    if (props.recording && demo && import.meta.dev) {
      await new Promise<void>((resolve) => {
        const finish = () => { clearTimeout(timer); resolve() }
        const timer = window.setTimeout(finish, 1250)
        controller.signal.addEventListener('abort', finish, { once: true })
      })
      if (controller.signal.aborted || !matches()) return
    }
    if (!matches() || controller.signal.aborted) return
    const saved = local || demo
      ? Boolean(installStarterPlan(localStarterPlan(target), boards, tasks, { boardId }))
      : await timi.sendStarterPlan(target, boardId, controller.signal)
    if (controller.signal.aborted || boards.activeBoardId !== boardId ||
        (!demo && auth.currentUser?.id !== owner)) return
    if (!saved) {
      error.value = 'Тими не подтвердил сохранение плана. Проверьте ответ в чате и повторите попытку.'
      return
    }
    if (!demo) trackFunnel('plan_accepted')
    emit('installed', boardId)
  } catch {
    if (!controller.signal.aborted && matches()) {
      error.value = 'Тими сейчас недоступен. Повторите попытку или выберите шаблон.'
    }
  } finally {
    if (request === controller) { request = undefined; busy.value = false }
    emit('end', boardId, owner)
  }
}
</script>

<template>
  <section class="board-start ym-hide-content ui-brand-accent" :class="{ 'board-start--busy': busy }"
    aria-labelledby="board-start-title">
    <div class="board-start__composition">
      <div class="board-start__orb-stage">
        <div class="board-start__orb">
          <TimiHeroOrb :animated="animateOrb" :mode="busy ? 'thinking' : 'idle'" />
        </div>
      </div>
      <div class="board-start__lower">
      <template v-if="busy">
        <h2 id="board-start-title" class="board-start__title" role="status">{{ usingTemplate ? 'Собираю план по шаблону' : 'Тими составляет план' }}</h2>
        <p class="board-start__caption">Подбираем этапы и задачи для вашей цели.</p>
        <AppButton type="button" variant="ghost" :disabled="finishing" @click="cancel">{{ finishing ? 'Сохраняю план…' : 'Отменить' }}</AppButton>
      </template>
      <template v-else>
        <h2 id="board-start-title" class="board-start__title board-start__title--sr"><label for="board-start-goal">Чего вы хотите? Опишите цель для Тими.</label></h2>
        <form class="board-start__form" @submit.prevent="start()">
          <div class="board-start__composer" :class="{ 'is-invalid': goalLength > starterLimits.goal || !!error }">
            <textarea id="board-start-goal" ref="input" v-model="goal" class="ym-disable-keys" rows="1"
              autocomplete="off" :aria-invalid="goalLength > starterLimits.goal || !!error"
              :aria-describedby="error ? 'board-start-limit board-start-error' : 'board-start-limit'"
              placeholder="Опишите цель для новой доски…" @focus="inputFocused = true" @blur="inputFocused = false" @keydown="composerKeydown" />
            <div class="board-start__composer-footer">
              <p id="board-start-limit" class="board-start__limit" :class="{ 'is-visible': showLimit, 'is-invalid': goalLength > starterLimits.goal }">{{ goalLength }} / {{ starterLimits.goal }}</p>
              <AppButton type="submit" variant="primary" icon-only aria-label="Построить план с Тими" class="board-start__submit" :disabled="!goalLength">
                <ArrowUp :size="20" aria-hidden="true" />
              </AppButton>
            </div>
          </div>
          <p v-if="error" id="board-start-error" class="board-start__error" role="alert">{{ error }}</p>
        </form>
        <div class="board-start__actions">
          <AppButton v-if="!demo && goalLength" type="button" variant="ghost" @click="start(true)">Шаблон без ИИ</AppButton>
          <AppButton type="button" variant="ghost" @click="emit('skip')">Начать без плана</AppButton>
        </div>
      </template>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.board-start {
  position: absolute;
  z-index: 4;
  inset-block: var(--space-16) var(--space-4);
  inset-inline: max(var(--space-4), calc((100% - 44rem) / 2));
  display: grid;
  min-block-size: 0;
  overflow: visible;
  color: var(--color-text-primary);
  text-align: center;
  pointer-events: none;

  &__composition {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
    min-block-size: 0;
    justify-items: center;
    align-items: stretch;
    gap: var(--space-2);
    pointer-events: none;
  }

  // The actual mobile particle renderer, sized by the space left above the composer.
  &__orb-stage {
    display: grid;
    inline-size: 100%;
    min-block-size: 0;
    container-type: size;
    place-items: center;
  }

  &__orb {
    inline-size: min(100cqw, 100cqh, 520px);
    block-size: min(100cqw, 100cqh, 520px);
    aspect-ratio: 1;
    pointer-events: auto;
  }

  @container (width < 44px) or (height < 44px) {
    &__orb { display: none; }
  }

  &__lower {
    display: grid;
    inline-size: min(100%, 36rem);
    min-block-size: 6rem;
    align-content: end;
    justify-items: stretch;
    gap: var(--space-2);
    padding-block-end: var(--space-2);
    pointer-events: auto;
  }

  &__title {
    margin: 0;
    font-size: var(--text-md);
    font-weight: var(--weight-medium);
    line-height: var(--leading-tight);
  }

  &__title--sr {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  &__caption {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
  }

  &__form {
    display: grid;
    inline-size: 100%;
    gap: var(--space-2);
    margin-block-start: 0;
  }

  &__composer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: var(--space-2);
    padding: var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-xl);
    background-color: var(--glass-surface);
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);

    &:focus-within {
      border-color: var(--color-text-muted);
    }

    &.is-invalid {
      border-color: var(--color-error);
    }
  }

  textarea {
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--space-10);
    max-block-size: 8rem;
    box-sizing: border-box;
    resize: none;
    field-sizing: content;
    @include hide-scrollbar;
    padding: var(--space-2);
    color: inherit;
    font: inherit;
    line-height: var(--leading-normal);
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    outline: none;
    box-shadow: none;

    &::placeholder {
      color: var(--color-text-muted);
    }
  }

  &__composer-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-1);
  }

  &__limit {
    margin: 0;
    display: none;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    text-align: start;

    &.is-visible {
      display: block;
    }

    &.is-invalid {
      display: block;
      color: var(--color-error);
    }
  }

  &__submit {
    flex: 0 0 auto;
    border-radius: var(--radius-full);
  }

  &__error {
    margin: 0;
    color: var(--color-error);
    font-size: var(--text-sm);
    text-align: start;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    color: var(--color-text-secondary);
  }

  @include mobile {
    inset-inline: var(--space-4);
    inset-block: var(--space-4) var(--board-island-height);

    &__orb {
      inline-size: min(100cqw, 100cqh, 440px);
      block-size: min(100cqw, 100cqh, 440px);
    }
  }
}

:global(.light-theme) .board-start__orb {
  --timi-orb-filter: invert(1);
}
</style>
