<template>
  <div class="agent-surface" :class="[`is-${variant}`, { 'is-busy': typing || pending }]">
    <header class="agent-head">
      <div class="agent-head__title">
        <h1 v-if="isSection" class="agent-title">Агент</h1>
        <h3 v-else class="agent-title">Агент</h3>
        <p class="agent-status" aria-live="polite">
          <span v-if="typing || pending" class="agent-status__dot" aria-hidden="true" />
          {{ statusNote }}
        </p>
      </div>
      <div class="agent-head__actions">
        <button
          type="button"
          class="agent-round"
          aria-label="Новый чат"
          :disabled="pending || typing"
          @click="onNewChat"
        >
          <Plus :size="18" />
        </button>
        <button
          v-if="!isSection"
          type="button"
          class="agent-round"
          aria-label="Закрыть агента"
          @click="emit('close')"
        >
          <X :size="18" />
        </button>
      </div>
    </header>

    <!-- Hero-карточка референса: одна доминирующая градиентная плоскость.
    Без результата — приветствие, с результатом — крупное dot-matrix число. -->
    <section class="agent-hero" aria-label="Результат агента">
      <AgentGlow class="agent-hero__glow" />
      <div class="agent-hero__top">
        <span class="agent-hero__label">{{ lastResult ? 'Последний результат' : 'Новый разговор' }}</span>
        <span class="agent-hero__badge" aria-hidden="true"><Sparkles :size="13" /></span>
      </div>
      <div v-if="lastResult" class="agent-hero__center">
        <AppDotNumber
          class="agent-hero__digits"
          :value="String(lastResult.total)"
          :label="`${lastResult.total} ${lastResult.totalWord}`"
        />
        <span class="agent-hero__unit">{{ lastResult.totalWord }}</span>
      </div>
      <div v-else class="agent-hero__center agent-hero__center--empty">
        <p class="agent-hero__hello">{{ helloLine }}</p>
        <p class="agent-hero__title">Чем помочь сегодня?</p>
      </div>
      <p class="agent-hero__caption">
        {{ lastResult ? 'изменено на доске' : 'Задай вопрос или опиши цель' }}
      </p>
    </section>

    <!-- Быстрые действия: в секции — только пустое состояние, чип заполняет
    композер и не отправляет. В панели — постоянный ряд над композером. -->
    <div v-if="showChips" class="agent-actions" role="group" aria-label="Быстрые действия">
      <button
        v-for="chip in chips"
        :key="chip.draft"
        type="button"
        class="agent-chip"
        :disabled="pending || typing"
        @click="onChip(chip)"
      >
        {{ chip.label }}
      </button>
    </div>

    <AgentThread
      :rows="threadRows"
      :show-empty="false"
      :live-request="liveRequest"
      :typing="typing"
      :waiting-note="waitingNote"
      :live-error="liveError"
      :can-retry="Boolean(lastFailed)"
      :busy="pending || typing"
      @option="askOption"
      @open-link="openLink"
      @retry="retry"
    />

    <!-- Переключатель чатов: честная группа с aria-current, не tablist. -->
    <AgentChats
      v-if="chats.length > 1"
      :chats="chats"
      :active-id="activeChatId"
      :disabled="pending || typing"
      @select="onSelectChat"
    />

    <AgentComposer
      ref="composerRef"
      v-model="request"
      :placeholder="composerPlaceholder"
      :busy="pending || typing"
      @submit="submit"
    />
  </div>
</template>

<script setup lang="ts">
import { Plus, Sparkles, X } from 'lucide-vue-next'
import type { AiEntityRef, AiMemoryEntry } from '~/types/ai.types'
import { useAiAgent } from '~/composables/useAiAgent'
import { linksFromQuotedTitles, stripPublicFallbackNotice } from '~/utils/ai/chat'

const props = withDefaults(
  defineProps<{
    variant?: 'panel' | 'section'
  }>(),
  { variant: 'panel' }
)

const emit = defineEmits<{
  (e: 'close'): void
}>()

const uiStore = useUIStore()
const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const userStore = useUserStore()
const {
  ask,
  pending,
  status,
  memory,
  liveRequest,
  liveError,
  chats,
  activeChatId,
  createChat,
  selectChat,
} = useAiAgent()
const request = ref('')
const composerRef = ref<{ focus: () => void; resize: () => void } | null>(null)

const isSection = computed(() => props.variant === 'section')
const streamId = ref('')
const streamed = ref('')
const shouldStream = ref(false)
const typing = ref(false)
const heldRowId = ref('')
// Текст неудавшейся отправки — кнопка «Ещё раз» повторяет именно его.
const lastFailed = ref('')
let streamTimer: number | null = null
let typingTimer: number | null = null
let typingUntil = 0
let queuedStream: { id: string; text: string } | null = null

const TYPING_MIN_MS = 700

// Имена состояний — одни и те же в строке статуса и в пилюле ожидания.
const STATUS_THINKING = 'Думает'
const STATUS_APPLYING = 'Правит доску'

const statusNote = computed(() => {
  if (status.value === 'applying') return STATUS_APPLYING
  if (status.value === 'thinking' || typing.value) return STATUS_THINKING
  if (liveError.value) return 'Не вышло'
  if (!boardWritable.value) return 'Только читает'
  return 'Готов'
})

const waitingNote = computed(() =>
  status.value === 'applying' ? STATUS_APPLYING : STATUS_THINKING
)

const composerPlaceholder = computed(() =>
  boardWritable.value ? 'Цель или вопрос…' : 'Спроси о доске…'
)

const boardWritable = computed(() => {
  const board = branchesStore.getActiveBoard()
  return !board?.shared || board.role === 'owner' || board.role === 'editor'
})

const helloLine = computed(() => {
  const hour = new Date().getHours()
  const hello =
    hour < 6 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'
  const raw = userStore.profile.name.trim()
  const first = raw.split(/\s+/)[0] || ''
  if (!first || first.toLowerCase() === 'cof') return `${hello}.`
  return `${hello}, ${first}.`
})

type Chip = { label: string; draft: string }

// Пять чипов секции — входы в пустое состояние: подставляют текст в композер,
// но не отправляют его сами. Панель сохраняет утверждённые три/два чипа.
const SECTION_CHIPS: Chip[] = [
  { label: 'Что делать сегодня', draft: 'Что делать сегодня?' },
  { label: 'Разложить цели', draft: 'Разложи текущие цели на этапы' },
  { label: 'Новая привычка', draft: 'Добавь привычку читать 20 минут' },
  { label: 'План на неделю', draft: 'Собери план на неделю по текущим задачам' },
  { label: 'Сводка по доске', draft: 'Кратко расскажи, что сейчас на доске' },
]

const PANEL_CHIPS = computed<string[]>(() =>
  boardWritable.value
    ? ['Что сделать сегодня?', 'Привычка читать 20 минут', 'Что на доске?']
    : ['План на сегодня?', 'Что на доске?']
)

const chips = computed<Chip[]>(() => {
  if (isSection.value) return SECTION_CHIPS
  return PANEL_CHIPS.value.map((label) => ({ label, draft: label }))
})

// Первое сообщение или ошибка скрывают чипы секции: hero-карточка остаётся
// одной и той же, меняется только её содержимое.
const hasConversation = computed(
  () =>
    memory.value.length > 0 ||
    Boolean(liveRequest.value) ||
    pending.value ||
    typing.value ||
    Boolean(liveError.value)
)
const showChips = computed(() => (isSection.value ? !hasConversation.value : true))

function pluralRu(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

// Привычка — отдельный счётчик в карточке результата: для пользователя
// это не «задача».
const KIND_ORDER = ['branch', 'milestone', 'task', 'habit', 'tag', 'reward'] as const
const KIND_WORDS: Record<string, [string, string, string]> = {
  branch: ['ветка', 'ветки', 'веток'],
  milestone: ['этап', 'этапа', 'этапов'],
  task: ['задача', 'задачи', 'задач'],
  habit: ['привычка', 'привычки', 'привычек'],
  tag: ['тег', 'тега', 'тегов'],
  reward: ['награда', 'награды', 'наград'],
}

type ResultPart = { key: string; count: number; word: string }
type RowResult = {
  edited: boolean
  total: number
  totalWord: string
  parts: ResultPart[]
}

type ChatRow = {
  id: string
  role: 'user' | 'assistant'
  text: string
  links?: AiEntityRef[]
  result?: RowResult | null
  question?: string
  options?: string[]
}

// Сводка результата считается по реальным ссылкам строки; если ссылок нет,
// но правки применялись — честный fallback без выдуманных чисел.
function resultOf(entry: AiMemoryEntry, links: AiEntityRef[]): RowResult {
  if (!entry.applied?.length) {
    return { edited: false, total: 0, totalWord: '', parts: [] }
  }
  const counts = new Map<string, number>()
  for (const link of links) {
    const key = link.kind === 'task' && isHabitLink(link) ? 'habit' : link.kind
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const parts: ResultPart[] = []
  for (const kind of KIND_ORDER) {
    const count = counts.get(kind)
    const forms = KIND_WORDS[kind]
    if (!count || !forms) continue
    parts.push({ key: kind, count, word: pluralRu(count, forms[0], forms[1], forms[2]) })
  }
  const total = parts.reduce((sum, part) => sum + part.count, 0)
  return {
    edited: true,
    total,
    totalWord: pluralRu(total, 'объект', 'объекта', 'объектов'),
    parts,
  }
}

// Уточняющий вопрос распознаётся в UI по тексту ответа: предложение с «?» плюс
// 1–3 варианта в кавычках. Структурного поля для вопроса в мозге агента нет —
// файлы мозга по тикету не трогаем.
function clarifying(text: string) {
  // Кавычки «» внутри вопроса допустимы: «…ветку «Тело»?» — частый формат.
  const match = text.match(/[^.!?]{6,160}\?/u)
  if (!match) return null
  const options: string[] = []
  for (const quoted of text.matchAll(/«([^»]{1,60})»/g)) {
    const option = (quoted[1] || '').trim()
    if (option && !options.includes(option)) options.push(option)
  }
  if (!options.length) return null
  const rest = text.replace(match[0], '').replace(/\s+/g, ' ').trim()
  return { question: match[0].trim(), options: options.slice(0, 3), text: rest }
}

const thread = computed<ChatRow[]>(() => {
  const catalog = {
    tasks: tasksStore.tasks.map((task) => ({ id: task.id, title: task.title })),
    branches: branchesStore.branches.map((branch) => ({
      id: branch.id,
      displayName: branch.displayName,
      milestones: (branch.milestones || []).map((milestone) => ({
        id: milestone.id,
        name: milestone.name,
      })),
    })),
  }
  const rows: ChatRow[] = []
  for (const entry of [...memory.value].slice().reverse() as AiMemoryEntry[]) {
    const raw = stripPublicFallbackNotice(entry.message)
    rows.push({ id: `u-${entry.at}`, role: 'user', text: entry.request })
    const clar = clarifying(raw)
    if (clar) {
      rows.push({
        id: `a-${entry.at}`,
        role: 'assistant',
        text: clar.text,
        question: clar.question,
        options: clar.options,
      })
      continue
    }
    const links = entry.links?.length ? entry.links : linksFromQuotedTitles(raw, catalog)
    rows.push({
      id: `a-${entry.at}`,
      role: 'assistant',
      text: raw,
      links,
      result: resultOf(entry, links),
    })
  }
  return rows
})

const visibleThread = computed(() =>
  thread.value.filter((row) => row.id !== heldRowId.value)
)

// Строки ленты: текст стримящейся строки подменяется текущим кадром, метки
// ссылок считаются здесь — тред остаётся презентационным.
const threadRows = computed(() =>
  visibleThread.value.map((row) => ({
    id: row.id,
    role: row.role,
    text: visibleText(row),
    streaming: isStreaming(row.id),
    question: row.question,
    options: row.options,
    result: row.result,
    links: row.links?.map((link) => ({
      ...link,
      kindLabel: kindLabel(link),
      ariaLabel: `${kindLabel(link)} ${link.label}`,
    })),
  }))
)

// Последний результат с правками — герой-число карточки: та же сумма, что в
// карточке результата, но крупно и без разбивки.
const lastResult = computed(() => {
  for (let index = threadRows.value.length - 1; index >= 0; index -= 1) {
    const result = threadRows.value[index]?.result
    if (result?.edited && result.total > 0) return result
  }
  return null
})

function isHabitLink(link: AiEntityRef) {
  if (link.kind !== 'task') return false
  return tasksStore.tasks.find((task) => task.id === link.id)?.type === 'HABIT'
}

function kindLabel(link: AiEntityRef) {
  if (link.kind === 'branch') return 'Ветка'
  if (link.kind === 'milestone') return 'Этап'
  if (link.kind === 'tag') return 'Тег'
  if (link.kind === 'reward') return 'Награда'
  return isHabitLink(link) ? 'Привычка' : 'Задача'
}

function isStreaming(id: string) {
  return (
    streamId.value === id &&
    streamed.value !== thread.value.find((row) => row.id === id)?.text
  )
}

function visibleText(row: ChatRow) {
  if (row.role === 'assistant' && streamId.value === row.id && streamed.value) {
    return streamed.value
  }
  return row.text
}

function prefersReducedMotion() {
  return import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function stopStream() {
  if (streamTimer !== null) {
    window.clearInterval(streamTimer)
    streamTimer = null
  }
}

function startStream(id: string, text: string) {
  stopStream()
  streamId.value = id
  if (prefersReducedMotion() || text.length < 4) {
    streamed.value = text
    return
  }
  streamed.value = ''
  let index = 0
  const step = Math.max(3, Math.ceil(text.length / 28))
  streamTimer = window.setInterval(() => {
    index += step
    streamed.value = text.slice(0, index)
    if (index >= text.length) stopStream()
  }, 16)
}

function firstTaskId(link: AiEntityRef) {
  if (link.kind === 'task') return link.id
  if (link.kind === 'milestone') {
    for (const branch of branchesStore.branches) {
      const milestone = (branch.milestones || []).find((item) => item.id === link.id)
      if (milestone?.taskIds?.[0]) return milestone.taskIds[0]
    }
  }
  if (link.kind === 'branch') {
    const branch = branchesStore.branches.find((item) => item.id === link.id)
    for (const milestone of branch?.milestones || []) {
      if (milestone.taskIds?.[0]) return milestone.taskIds[0]
    }
  }
  return ''
}

function closeSurface() {
  if (!isSection.value) emit('close')
}

function openLink(link: AiEntityRef) {
  if (link.kind === 'task') {
    uiStore.navigateToTarget({ kind: 'task', id: link.id })
    closeSurface()
    return
  }
  if (link.kind !== 'branch' && link.kind !== 'milestone') return
  if (isSection.value) {
    const taskId = firstTaskId(link)
    if (taskId) uiStore.navigateToTarget({ kind: 'task', id: taskId })
    else uiStore.setActiveNav('tasks')
    return
  }
  uiStore.navigateToTarget({ kind: link.kind, id: link.id })
  closeSurface()
}

async function submit() {
  if (request.value.trim().length < 2 || pending.value || typing.value) return
  const text = request.value
  request.value = ''
  lastFailed.value = ''
  shouldStream.value = true
  const ok = await ask(text)
  if (!ok && !request.value.trim()) {
    request.value = text
    lastFailed.value = text
  }
}

function submitHint(hint: string) {
  request.value = hint
  void submit()
}

function onChip(chip: Chip) {
  if (isSection.value) {
    // Вход мобильной секции — тот же канал, что у кнопки шапки: черновик в
    // uiStore, дальше watcher заполняет поле и ставит фокус, но не отправляет.
    uiStore.aiDraft = chip.draft
    return
  }
  submitHint(chip.draft)
}

// Выбор варианта уточняющего вопроса отправляется сразу, без подтверждения.
function askOption(option: string) {
  submitHint(option)
}

function retry() {
  if (!lastFailed.value || pending.value || typing.value) return
  void submitHint(lastFailed.value)
}

function onNewChat() {
  if (pending.value || typing.value) return
  createChat()
  request.value = ''
  liveError.value = ''
  lastFailed.value = ''
  if (!isSection.value) nextTick(() => composerRef.value?.focus())
}

function onSelectChat(chatId: string) {
  if (pending.value || typing.value) return
  if (chatId === activeChatId.value) return
  selectChat(chatId)
}

// Вход из чипа/кнопки шапки: секция только заполняет поле и ставит фокус,
// панель — ещё и отправляет, как в механике раунда 1.
watch(
  () => uiStore.aiDraft,
  (draft) => {
    if (!draft || pending.value) return
    request.value = uiStore.consumeAiDraft()
    nextTick(() => {
      composerRef.value?.focus()
      if (!isSection.value) void submit()
    })
  },
  { immediate: true }
)

function stopTypingTimer() {
  if (typingTimer === null) return
  window.clearTimeout(typingTimer)
  typingTimer = null
}

function releaseTyping() {
  typing.value = false
  heldRowId.value = ''
  const next = queuedStream
  queuedStream = null
  if (next) startStream(next.id, next.text)
}

watch(pending, (value) => {
  if (value) {
    stopTypingTimer()
    typingUntil = Date.now() + TYPING_MIN_MS
    typing.value = true
    return
  }
  const rest = Math.max(0, typingUntil - Date.now())
  if (!rest) {
    releaseTyping()
    return
  }
  typingTimer = window.setTimeout(() => {
    typingTimer = null
    releaseTyping()
  }, rest)
})

watch(
  () => memory.value[0]?.at,
  (at) => {
    if (!at || !shouldStream.value) return
    shouldStream.value = false
    const id = `a-${at}`
    // Текст берём из собранной строки треда: вопрос и правки уже разложены по
    // блокам, а стримим ровно то, что покажет row.text — иначе isStreaming
    // никогда не сравняется с концом строки и aria-busy залипнет.
    const text = thread.value.find((row) => row.id === id)?.text || ''
    if (typing.value) {
      heldRowId.value = id
      queuedStream = { id, text }
      return
    }
    startStream(id, text)
  }
)

onBeforeUnmount(() => {
  stopStream()
  stopTypingTimer()
})

defineExpose({
  focusComposer() {
    nextTick(() => composerRef.value?.focus())
  },
})
</script>

<style scoped lang="scss">
// ── Поверхность агента ─────────────────────────────────────────────────────
// Чёрный холст и палитра референса: assets/styles/tokens/_agent.scss задаёт
// токены, здесь они раздаются дочерним компонентам (лента, чипы, композер)
// через переопределение стандартных токенов на поддереве.
.agent-surface {
  --color-bg: var(--agent-canvas);
  --color-surface-1: var(--agent-surface-1);
  --color-surface-2: var(--agent-surface-2);
  --color-text-primary: var(--agent-ink);
  --color-text-secondary: var(--agent-ink-dim);
  --color-text-muted: var(--agent-ink-faint);
  --ui-border-color: var(--agent-line);

  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-inline-size: 0;
  min-block-size: 0;
  block-size: 100%;
  padding-block-end: var(--space-2);
  color: var(--agent-ink);
  background: var(--agent-canvas);
}

// ── Шапка: заголовок по центру, круглые действия справа ────────────────────
.agent-head {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  flex: 0 0 auto;
  padding: var(--space-3) var(--space-4) 0;
}

.agent-head__title {
  grid-column: 2;
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  min-inline-size: 0;
  text-align: center;
}

.agent-title {
  margin: 0;
  color: var(--agent-ink);
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
}

.agent-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin: 0;
  color: var(--agent-ink-dim);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-status__dot {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-accent);
  animation: agent-pulse 1.4s var(--ease-standard) infinite;
}

.agent-head__actions {
  grid-column: 3;
  display: inline-flex;
  justify-self: end;
  gap: var(--space-1);
}

.agent-round {
  display: inline-grid;
  place-items: center;
  inline-size: var(--control-height-md);
  block-size: var(--control-height-md);
  padding: 0;
  border: 1px solid var(--agent-line);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--agent-ink) 6%, transparent);
  color: var(--agent-ink);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard);

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 50%, transparent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--agent-ink) 12%, transparent);
    }
  }
}

// ── Hero-карточка: одна доминирующая градиентная плоскость ─────────────────
.agent-hero {
  position: relative;
  z-index: 1;
  overflow: hidden;
  flex: 0 0 auto;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: var(--space-2);
  margin-inline: var(--space-4);
  padding: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--agent-on-hero) 10%, transparent);
  border-radius: calc(var(--radius-lg) + var(--space-2));
  // Без WebGL карточка остаётся на последнем стопе градиента.
  background: var(--agent-hero-low);
  color: var(--agent-on-hero);
}

.is-section .agent-hero {
  block-size: clamp(220px, 36vh, 340px);
}

.is-panel .agent-hero {
  block-size: 180px;
}

.is-panel .agent-hero__title {
  font-size: var(--text-xl);
}

.is-panel .agent-head {
  // Ручка ресайза живёт на верхней кромке — заголовку нужен отступ под неё.
  padding-block-start: var(--space-6);
}

.agent-hero__top,
.agent-hero__center,
.agent-hero__caption {
  position: relative;
  z-index: 1;
}

.agent-hero__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.agent-hero__label {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--agent-on-hero-dim);
}

.agent-hero__badge {
  display: inline-grid;
  place-items: center;
  inline-size: var(--control-height-sm);
  block-size: var(--control-height-sm);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--agent-on-hero) 14%, transparent);
  color: var(--agent-on-hero);
}

.agent-hero__center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-block-size: 0;
  text-align: center;
}

.agent-hero__digits {
  // Крупное dot-matrix референса: не мельче 64 px, на телефоне растёт с шириной.
  font-size: clamp(var(--space-16), 22vw, calc(var(--space-16) + var(--space-10)));
}

.agent-hero__digits :deep(.app-dot-number__dot) {
  fill: color-mix(in srgb, var(--agent-on-hero) 20%, transparent);
}

.agent-hero__digits :deep(.app-dot-number__dot.is-lit) {
  fill: var(--agent-on-hero);
}

.agent-hero__unit {
  color: var(--agent-on-hero-dim);
  font-size: var(--text-sm);
}

.agent-hero__hello {
  margin: 0;
  color: var(--agent-on-hero-dim);
  font-size: var(--text-md);
  line-height: var(--leading-tight);
}

.agent-hero__title {
  margin: 0;
  max-inline-size: 18ch;
  color: var(--agent-on-hero);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
}

.agent-hero__caption {
  margin: 0;
  color: var(--agent-on-hero-dim);
  font-size: var(--text-xs);
}

// ── Чипы ───────────────────────────────────────────────────────────────────
.agent-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: nowrap;
  gap: var(--space-2);
  min-inline-size: 0;
  padding-inline: var(--space-4);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  // Правый фейд — намёк на скролл. Маска не меняет hit-testing.
  mask-image: linear-gradient(
    to right,
    rgb(0 0 0) 0,
    rgb(0 0 0) calc(100% - var(--space-6)),
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to right,
    rgb(0 0 0) 0,
    rgb(0 0 0) calc(100% - var(--space-6)),
    transparent 100%
  );

  @include hide-scrollbar;
}

.agent-chip {
  flex: 0 0 auto;
  max-inline-size: 15rem;
  min-block-size: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  overflow: hidden;
  border: 1px solid var(--agent-line);
  border-radius: var(--radius-full);
  background: var(--agent-surface-2);
  color: var(--agent-ink-dim);
  font: inherit;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      color: var(--agent-ink);
      background: color-mix(in srgb, var(--agent-ink) 12%, var(--agent-surface-2));
    }
  }
}

@include mobile {
  .agent-chip {
    // На пальце чип — контрол: не ниже 44 px.
    min-block-size: var(--touch-target);
  }
}

// ── Лента, чаты, композер: только раскладка, вид — в своих компонентах ─────
.agent-thread {
  flex: 1;
  min-block-size: 0;
  // Верхняя кромка ленты уходит в прозрачность: карточки не режутся «ножом»
  // о hero-плоскость при автоскролле к последнему сообщению.
  mask-image: linear-gradient(to bottom, transparent 0, rgb(0 0 0) var(--space-4));
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, rgb(0 0 0) var(--space-4));
}

.is-section .agent-thread {
  // Лента — единственный сжимаемый блок: при коротком visualViewport (клавиатура)
  // она уступает первой, композер и hero остаются на месте.
  min-block-size: 0;
}

.agent-chats {
  flex: 0 0 auto;
}

.agent-composer {
  flex: 0 0 auto;
}

@keyframes agent-pulse {
  0%,
  100% {
    opacity: 0.45;
  }

  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-status__dot {
    animation: none;
  }

  .agent-round,
  .agent-chip {
    transition: none;
  }
}
</style>
