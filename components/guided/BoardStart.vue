<script setup lang="ts">
import { installStarterPlan, targetStarterBoard } from '~/utils/installStarterPlan'
import { localStarterPlan, previewFromReply, sensitiveInput, starterLimits } from '~/utils/starterPlan'
import { trackFunnel } from '~/utils/onboardingFunnel'

const props = defineProps<{ boardId: string; owner: string; demo: boolean; recording?: boolean }>()
const emit = defineEmits<{ skip: []; begin: []; installed: [boardId: string] }>()
const auth = useAuthStore()
const access = useAccessStore()
const boards = useBranchesStore()
const tasks = useTasksStore()
const goal = ref('')
const input = ref<HTMLInputElement>()
const busy = ref(false)
const usingTemplate = ref(false)
const error = ref('')
const attempted = ref(false)
let request: AbortController | undefined
let typing: { kill: () => void } | undefined
let disposed = false

function cancel() {
  request?.abort()
  request = undefined
  busy.value = false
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

async function start(local = false) {
  if (busy.value) return
  const target = goal.value.trim()
  if (!target || target.length > starterLimits.goal || sensitiveInput(target)) {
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
  attempted.value = true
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
    let plan = local || demo ? localStarterPlan(target) : null
    if (!plan) {
      const response = await $fetch('/api/ai/act', {
        method: 'POST',
        body: { text: [
          'Составь план для пустой доски сразу, без уточняющих вопросов. Верни одно действие createBoardPlan с тремя последовательными этапами.',
          'Дай каждому этапу короткое название и одну конкретную задачу в tasks. Первая задача должна быть выполнима сегодня.',
          'Цель пользователя: ' + target,
        ].join('\n') },
        retry: 0,
        timeout: 25000,
        signal: controller.signal,
      })
      plan = previewFromReply(target, response)
    }
    if (controller.signal.aborted || !matches()) return
    if (!plan || !installStarterPlan(plan, boards, tasks, { boardId })) {
      error.value = 'План не удалось построить. Повторите попытку или выберите шаблон.'
      return
    }
    if (!demo) trackFunnel('plan_accepted')
    emit('installed', boardId)
  } catch {
    if (!controller.signal.aborted && matches()) {
      error.value = 'Тими сейчас недоступен. Повторите попытку или выберите шаблон.'
    }
  } finally {
    if (request === controller) cancel()
  }
}
</script>

<template>
  <div class="board-start ym-hide-content ui-brand-accent" :class="{ 'board-start--busy': busy }">
    <template v-if="busy">
      <div class="board-start__status">
        <TimiAvatar :size="28" />
        <p role="status">{{ usingTemplate ? 'Создаём этапы из шаблона…' : 'Тими строит этапы на доске…' }}</p>
        <button type="button" @click="cancel">Отменить</button>
      </div>
      <div class="board-start__skeleton" aria-hidden="true">
        <span v-for="step in 3" :key="step" />
      </div>
    </template>
    <template v-else>
      <form class="board-start__form" @submit.prevent="start()">
        <label for="board-start-goal">С какой цели начнём?</label>
        <div class="board-start__line">
          <input id="board-start-goal" ref="input" v-model="goal" class="ym-disable-keys" type="text"
            :maxlength="starterLimits.goal" autocomplete="off" placeholder="Например, запустить свой проект" />
          <AppButton type="submit" variant="primary">Построить план</AppButton>
        </div>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else>{{ recording && demo ? 'Запись с новой доски · локальный шаблон' : demo ? 'В демо используется готовый шаблон.' : 'Тими разложит цель на этапы и задачи.' }}</p>
      <div class="board-start__actions">
        <button v-if="attempted && error && !demo" type="button" @click="start(true)">Использовать шаблон</button>
        <button type="button" @click="emit('skip')">Начать с пустой доски</button>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.board-start {
  position: absolute;
  z-index: 4;
  inset-block-start: 39%;
  inset-inline: max(var(--space-4), calc((100% - 35rem) / 2));
  color: var(--color-text-primary);
  text-align: center;
  font-size: var(--text-md);

  &--busy {
    inset-block-start: 29%;
  }

  &__skeleton {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-3);
    margin-block-start: var(--space-3);

    span {
      min-block-size: 2rem;
      border: 1px dashed var(--color-border);
      border-radius: var(--radius-md);
    }
  }


  &__form {
    display: grid;
    gap: var(--space-3);

    label {
      font-weight: 600;
    }
  }

  &__line,
  &__status,
  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: var(--space-2);
  }

  input {
    flex: 1 1 13rem;
    min-inline-size: 0;
    padding: var(--space-2) var(--space-3);
    color: inherit;
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  p {
    margin: var(--space-2) 0;
  }
}
</style>
