<script setup lang="ts">
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import { localStarterPlan, previewFromReply, sensitiveInput, starterLimits, type StarterPlan } from '~/utils/starterPlan'
import { trackFunnel } from '~/utils/onboardingFunnel'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'
import { planStageLook } from '~/utils/planLook'
import StagePulse from '~/components/branch/StagePulse.vue'

const MilestoneNode = defineAsyncComponent(() => import('~/components/branch/MilestoneNode.vue'))
const props = defineProps<{ busy?: boolean }>()
const auth = useAuthStore()
const access = useAccessStore()
const emit = defineEmits<{ accept: [plan: StarterPlan]; preview: [visible: boolean] }>()
const goal = ref('')
const context = ref('')
const plan = ref<StarterPlan | null>(null)
const loading = ref(false)
const warning = ref('')
const fallback = ref(false)
const editing = ref(-1)
const input = ref<HTMLInputElement>()
const review = ref<HTMLElement>()
const focusTitle = ref<HTMLElement>()
const ideas = ['Запустить свой проект', 'Заговорить на английском', 'Вернуться в форму']
const invalid = computed(() => plan.value?.stages.some(s => !s.title.trim() || !s.task.trim() || sensitiveInput(s.title + ' ' + s.task)))
let request: AbortController | undefined
let entered = false

watch(plan, value => emit('preview', !!value), { immediate: true })
onBeforeUnmount(() => request?.abort())
function choose(value: string) {
  goal.value = value
  input.value?.focus()
}
function revise() {
  plan.value = null
  warning.value = ''
  editing.value = -1
  nextTick(() => input.value?.focus())
}
function edit(index: number) {
  editing.value = index
  nextTick(() => focusTitle.value?.querySelector('input')?.focus())
}
async function generate() {
  if (loading.value || props.busy || !auth.isAuthenticated || access.isDemo) return
  const owner = auth.currentUser?.id
  const cloud = auth.authMode === 'cloud' && !!owner
  const validOwner = () => auth.currentUser?.id === owner && (!cloud || auth.cloudSessionStatus === 'verified')
  if (!validOwner()) { warning.value = 'Подтвердите аккаунт и повторите запрос.'; return }
  warning.value = ''
  const target = goal.value.trim()
  if (!target) {
    warning.value = 'Напишите, чего хотите достичь.'
    input.value?.focus()
    return
  }
  if (target.length > starterLimits.goal || context.value.trim().length > starterLimits.context) {
    warning.value = 'Сократите цель до ' + starterLimits.goal + ' символов, условия до ' + starterLimits.context + '.'
    return
  }
  if (sensitiveInput(target + ' ' + context.value)) {
    warning.value = 'Уберите пароли, номера и контактные данные из описания.'
    return
  }
  if (!entered) entered = trackFunnel('goal_entered')
  loading.value = true
  const controller = new AbortController()
  request = controller
  let preview: StarterPlan | null = null
  try {
    const text = [
      'Составь план для новой доски сразу, без уточняющих вопросов. Верни одно действие createBoardPlan с тремя последовательными этапами.',
      'Для каждого этапа дай короткое название и одну конкретную задачу в tasks. Первая задача должна быть выполнима сегодня.',
      'Цель пользователя: ' + target,
      context.value.trim() ? 'Условия: ' + context.value.trim() : '',
    ].join('\n')
    const response = await $fetch('/api/ai/act', {
      method: 'POST', headers: cloud && owner ? { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } : undefined, body: { text }, retry: 0, timeout: 60000, signal: controller.signal,
    })
    preview = previewFromReply(target, response)
  } catch (error) {
    const issue = error as { statusCode?: number; status?: number; data?: { reason?: string; data?: { reason?: string } } }
    if ((issue?.statusCode ?? issue?.status) === 401 || (issue?.data?.data ?? issue?.data)?.reason === 'account-mismatch') {
      warning.value = 'Подтвердите аккаунт и повторите запрос.'
      return
    }
    // Fall back to the local template if the provider is offline or rate limited.
  } finally {
    loading.value = false
  }
  if (controller.signal.aborted) return
  if (!validOwner()) { warning.value = 'Подтвердите аккаунт и повторите запрос.'; return }
  fallback.value = !preview
  plan.value = preview || localStarterPlan(target)
  editing.value = -1
  trackFunnel('plan_preview')
  nextTick(() => review.value?.focus({ preventScroll: true }))
}
function accept() {
  if (!plan.value || invalid.value || loading.value || props.busy) return
  emit('accept', { goal: plan.value.goal, stages: plan.value.stages.map(s => ({ title: s.title.trim(), task: s.task.trim() })) })
}
</script>

<template>
  <div class="goal-planner ym-hide-content ui-brand-accent">
    <form v-if="!plan" class="goal-entry" @submit.prevent="generate">
      <div class="goal-line">
        <div class="goal-input">
          <TimiAvatar :size="28" />
          <input type="text" ref="input" v-model="goal" class="ym-disable-keys" aria-label="Ваша цель" autocomplete="off"
            :disabled="loading" placeholder="Чего хотите достичь?" />
        </div>
        <AppButton v-if="!loading" variant="primary" type="submit" :disabled="busy">Составить план</AppButton>
        <AppButton v-else variant="secondary" type="button" @click="request?.abort()">Отменить</AppButton>
      </div>
      <div v-if="!goal && !loading" class="goal-examples">
        <button v-for="idea in ideas" :key="idea" type="button" @click="choose(idea)">{{ idea }}</button>
      </div>
      <input v-else-if="!loading" type="text" v-model="context" class="goal-context ym-disable-keys"
        autocomplete="off" aria-label="Срок и условия" placeholder="Срок и условия, если важно" />
      <p v-if="loading" role="status">Тими подбирает этапы и первое дело на сегодня…</p>
      <p v-else-if="warning" role="alert">{{ warning }}</p>
      <p v-else-if="goal" class="goal-note">Тими использует ИИ. Не указывайте личные данные.</p>
    </form>
    <template v-else>
      <div ref="review" tabindex="-1" class="goal-review">
        <strong>{{ plan.goal }}</strong>
        <button type="button" :disabled="busy || loading" @click="revise">Изменить цель</button>
      </div>
      <p v-if="fallback" role="status" class="goal-note">
        {{ loading ? 'Тими составляет план…' : 'Тими недоступен. Можно изменить шаблон.' }}
        <button v-if="!loading" type="button" :disabled="busy" @click="generate">Попробовать снова</button>
      </p>
      <ol v-if="editing < 0" class="goal-steps">
        <li v-for="(step, i) in plan.stages" :key="i">
          <svg v-if="i" class="goal-link" aria-hidden="true" viewBox="0 0 64 16" preserveAspectRatio="none">
            <StagePulse path="M0 8 C24 8 40 8 64 8" />
          </svg>
          <MilestoneNode ghost :data="{type:'milestone', branchId:'starter', milestone: {
            id:'starter-' + i, name:step.title, status:i ? 'pending' : 'active', taskIds:[], position: {x:0,y:0}, ...planStageLook(step.title, i)
          }}" :preview="{step:i + 1, title:step.title, includeTask:true}">
            <template #preview-task>
              <span class="goal-task"><b v-if="!i">Сегодня · </b>{{ step.task }}</span>
              <button type="button" class="edit-step" :aria-label="'Изменить этап ' + (i + 1)"
                :disabled="busy || loading" @click="edit(i)"><Pencil :size="18" aria-hidden="true" /></button>
            </template>
          </MilestoneNode>
        </li>
      </ol>
      <div v-if="editing >= 0" ref="focusTitle" class="goal-edit">
        <input type="text" v-model="plan.stages[editing].title" class="ym-disable-keys" :maxlength="starterLimits.title" aria-label="Название этапа" placeholder="Название этапа" />
        <input type="text" v-model="plan.stages[editing].task" class="ym-disable-keys" :maxlength="starterLimits.task" aria-label="Задача этапа" placeholder="Задача этапа" />
        <AppButton variant="primary" :disabled="invalid" @click="editing = -1">Готово</AppButton>
      </div>
      <p v-if="invalid" role="alert">Заполните название и задачу без личных данных.</p>
      <slot v-if="editing < 0" name="before-confirm" />
      <div v-if="editing < 0" class="goal-confirm">
        <AppButton variant="primary" :disabled="busy || loading || invalid" @click="accept">
          Добавить на доску
        </AppButton>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.goal-planner {
  container-type: inline-size;
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  color: var(--color-text-primary);
  text-align: start;
  button:not(.app-button) {
    font: inherit;
    font-size: var(--text-sm);
    color: var(--color-text-secondary);
    cursor: pointer;
    background: transparent;
    border: 0;
    min-block-size: var(--control-height-sm);
    padding-inline: var(--space-2);
    &:hover { color: var(--color-text-primary); }
  }
  input {
    font: inherit;
    color: inherit;
    background: var(--color-surface-1);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    min-inline-size: 0;
    inline-size: 100%;
    block-size: var(--control-height);
    padding-inline: var(--space-4);
  }
  p { text-align: center; margin: var(--space-2) 0; }
}
.goal-entry, .goal-edit {
  max-inline-size: 700px;
  margin-inline: auto;
  display: grid;
  gap: var(--space-2);
}
.goal-line, .goal-examples, .goal-review, .goal-confirm {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.goal-review strong { overflow-wrap: anywhere; }
.goal-note { font-size: var(--text-sm); color: var(--color-text-secondary); }
.goal-input {
  position: relative;
  flex: 1;
  min-inline-size: 0;
  .timi-avatar { position: absolute; inset: 50% auto auto var(--space-3); transform: translateY(-50%); }
  input { padding-inline-start: var(--space-12); }
}
.goal-line {
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-xl);
  padding: var(--space-2);
  input { border: none; background: transparent; }
}
.goal-steps {
  display: grid;
  padding: 0;
  margin: var(--space-2) 0 var(--space-4);
  gap: var(--space-4);
  list-style: none;
  li { position: relative; min-inline-size: 0; }
  :deep(.milestone-node) {
    width: 100%;
    min-width: 0;
    box-shadow: none;
    border: var(--ui-border);
    border-radius: var(--radius-md);
  }
  :deep(.milestone-node .node-main) {
    position: relative;
    padding: var(--space-3) var(--space-12) var(--space-3) var(--space-4);
    gap: var(--space-1);
  }
  :deep(.milestone-node .node-icon), :deep(.milestone-node .node-edit-slot), :deep(.ghost-port) { display: none; }
  :deep(.node-title-row h4) {
    font-size: var(--text-md);
    white-space: normal;
  }
}
.goal-task {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
  b { color: var(--color-text-primary); font-weight: var(--weight-medium); }
}
.edit-step {
  position: absolute;
  inset: var(--space-1) var(--space-1) auto auto;
  display: grid;
  place-items: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  border-radius: var(--radius-full);
  &:hover { background: var(--color-surface-2); }
}
.goal-link {
  position: absolute;
  inline-size: var(--space-4);
  block-size: var(--space-4);
  inset: calc(0px - var(--space-4)) auto auto var(--space-8);
  transform-origin: left center;
  transform: translateY(-50%) rotate(90deg);
}
.goal-confirm { margin-block-start: var(--space-3); }
@container (max-width: 540px) {
  .goal-line { flex-direction: column; align-items: stretch; border-radius: var(--radius-lg); }
  .goal-examples { gap: 0; }
  .goal-confirm > * { width: 100%; }
}
@media (max-height: 740px) {
  .goal-steps { gap: var(--space-2); margin: var(--space-2) 0; }
  .goal-steps :deep(.milestone-node .node-main) { padding-block: var(--space-2); }
  .goal-task { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  .goal-link { inline-size: var(--space-2); inset-block-start: calc(0px - var(--space-2)); }
  .goal-confirm { margin-block-start: var(--space-2); }
}
</style>
