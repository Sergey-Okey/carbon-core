<template>
  <div
    class="agent-surface"
    :class="[`is-${variant}`, { 'is-busy': typing || pending, 'is-compact': showCompactHero }]"
  >
    <header class="agent-head">
      <div class="agent-head-main">
        <h1 v-if="isSection" class="agent-head-title">Агент</h1>
        <h3 v-else class="agent-head-title">Агент</h3>
        <div class="agent-head-actions">
          <AppButton
            type="button"
            variant="ghost"
            icon-only
            aria-label="Новый чат"
            :disabled="pending || typing"
            @click="onNewChat"
          >
            <Plus :size="18" />
          </AppButton>
          <AppButton
            v-if="!isSection"
            type="button"
            variant="ghost"
            icon-only
            aria-label="Закрыть агента"
            @click="emit('close')"
          >
            <X :size="20" />
          </AppButton>
        </div>
      </div>

      <div class="agent-head-meta">
        <p class="panel-head-note" aria-live="polite">
          <span v-if="typing || pending" class="panel-head-dot" aria-hidden="true" />
          <span class="panel-head-note__text">{{ statusNote }}</span>
        </p>
        <div
          v-if="!isSection"
          class="agent-head-board"
          role="group"
          aria-label="Текущая доска"
          :style="{ '--board-mark': boardMark }"
        >
          <span class="agent-head-board__dot" aria-hidden="true" />
          <span class="agent-head-board__name">{{ activeBoardName }}</span>
          <span v-if="!boardWritable" class="agent-head-board__mode">только чтение</span>
        </div>
      </div>
    </header>

    <!-- Hero: на телефоне — приветствие и волна, после первого сообщения
    сжимается до полосы с тем же холстом. На панели — постоянная полоса. -->
    <div class="agent-hero" :class="{ 'is-compact': showCompactHero }">
      <div v-if="!showCompactHero" class="agent-hero__copy">
        <p class="agent-hero__hello">{{ helloLine }}</p>
        <p v-if="isSection" class="agent-hero__title">Чем помочь сегодня?</p>
      </div>
      <AgentGlow class="agent-hero__glow" />
    </div>

    <!-- Быстрые действия: на панели — постоянный ряд, в секции — только пустое
    состояние. В секции чип заполняет композер и не отправляет сообщение. -->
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
      :show-empty="showEmpty"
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

    <!-- Переключатель чатов: без aria-controls и стрелочной навигации полный
    tablist был бы ловушкой, поэтому честная группа с aria-current.
    Ряд нужен, только когда выбирать из двух и более. -->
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
import { Plus, X } from 'lucide-vue-next'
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

const activeBoardName = computed(
  () => branchesStore.getActiveBoard()?.name || 'Рабочее пространство'
)
// Цвет маркера активной доски — тот же токен --board-mark, что у вкладок BoardTabs.
const boardMark = computed(
  () => branchesStore.getActiveBoard()?.markerColor || 'var(--color-accent)'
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

// Первое сообщение (или ошибка) сворачивает hero секции в полосу. Панель
// держит полосу постоянной: там hero — часть шапки, а не пустое состояние.
const hasConversation = computed(
  () =>
    memory.value.length > 0 ||
    Boolean(liveRequest.value) ||
    pending.value ||
    typing.value ||
    Boolean(liveError.value)
)
const showCompactHero = computed(() => isSection.value && hasConversation.value)
const showChips = computed(() => (isSection.value ? !hasConversation.value : true))

const showEmpty = computed(
  () => !memory.value.length && !liveRequest.value && !pending.value && !liveError.value
)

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
// Общая поверхность агента: шапка, hero-полоса, лента, чаты, чипы и композер.
// Мобильная секция и десктопная панель используют один и тот же DOM и одну
// логику; различие — только композиция и размеры.
.agent-surface {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--color-text-primary);
}

// Порядок блоков задан явно для всех: в секции чипы стоят над лентой, в
// панели — над композером. DOM общий, поэтому без order половина блоков
// осталась бы с нулевым порядком и стек перевернулся.
.agent-head {
  order: 1;
}
.agent-hero {
  order: 2;
}
.agent-actions {
  order: 3;
}
.agent-thread {
  order: 4;
}
.agent-chats {
  order: 5;
}
.agent-composer {
  order: 6;
}

.is-panel {
  .agent-thread {
    order: 3;
  }

  .agent-chats {
    order: 4;
  }

  .agent-actions {
    order: 5;
  }

  .agent-composer {
    order: 6;
  }
}

.agent-head {
  position: relative;
  z-index: 1;
  display: grid;
  gap: var(--space-1);
  flex: 0 0 auto;
  min-width: 0;
  padding: var(--space-3) var(--panel-padding) var(--space-2);
  border-block-end: var(--ui-border);
}

.agent-head-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-width: 0;
}

.agent-head-title {
  @include text-ellipsis;

  margin: 0;
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--heading-3-size);
  font-weight: var(--heading-3-weight);
  line-height: var(--heading-3-leading);
  letter-spacing: var(--heading-3-tracking);
}

.is-section .agent-head-title {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.agent-head-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  min-width: 0;
}

.panel-head-note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  margin: 0;
  min-width: 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.panel-head-note__text {
  @include text-clamp(2);
}

// Точка статуса: только живая — в простое её нет, слово «Готов» само
// говорит за состояние.
.panel-head-dot {
  width: var(--space-1);
  height: var(--space-1);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 12%, transparent);
}

.agent-surface.is-busy .panel-head-dot {
  animation: agent-pulse 1.4s var(--ease-standard) infinite;
}

// Контекст доски: маркер (тот же --board-mark, что у вкладок BoardTabs),
// имя и плашка режима.
.agent-head-board {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.agent-head-board__dot {
  width: var(--space-2);
  height: var(--space-2);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--board-mark, var(--color-accent));
}

.agent-head-board__name {
  @include text-ellipsis;

  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

// Плашка режима чтения — граница и приглушённый текст, без нового цвета.
.agent-head-board__mode {
  flex: 0 0 auto;
  padding: 1px var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

.agent-head-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
}

// Hero-зона секции: в пустом состоянии растянута, после первого сообщения
// сжимается в полосу без анимации высоты (переключение в один кадр).
.agent-hero {
  position: relative;
  z-index: 0;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding-inline: var(--panel-padding);
  // Подложка на случай, если WebGL недоступен: остаётся стеклянная
  // поверхность на токенах, а не пустая полоса.
  background: color-mix(in srgb, var(--color-surface-1) 22%, transparent);
  text-align: center;
}

.is-panel .agent-hero {
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: flex-end;
  block-size: calc(var(--space-16) + var(--space-8));
  padding-block-end: var(--space-3);
  text-align: start;
}

.is-section .agent-hero.is-compact {
  flex: 0 0 auto;
  block-size: calc(var(--space-16) + var(--space-6));
}

.agent-hero__copy {
  position: relative;
  z-index: 1;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  pointer-events: none;
}

.agent-hero__hello {
  margin: 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.agent-hero__title {
  @include text-clamp(2);

  margin: 0;
  color: var(--color-text-primary);
  font-size: clamp(var(--text-lg), 7vw, var(--text-xl));
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.03em;
  overflow-wrap: break-word;
}

.agent-hero__glow {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 0;
}

// Чипы: на панели ряд постоянный, в секции — только пустое состояние.
// Один ряд с горизонтальным скроллом; на узких экранах видно ровно три.
.agent-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: nowrap;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2) var(--panel-padding);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  // Правый фейд — намёк на горизонтальный скролл, а не «нож» на чипе. Маска
  // не меняет hit-testing: клики по видимой части чипов работают.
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
  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-2) 40%, transparent);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background-color var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--color-accent) 34%, transparent);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

// На 320–430 px в кадре должны оставаться три чипа: остальные — за краем,
// ряд скроллится, а не рвётся на вторую строку.
@media (max-width: 360px) {
  .is-section .agent-chip {
    max-inline-size: calc((100% - 2 * var(--space-2)) / 3);
  }
}

// Лента — единственный скроллер поверхности.
.agent-thread {
  flex: 1;
}

.is-section .agent-thread {
  // Хром секции (шапка, hero, чипы, композер) не съедает ленту: на обычном
  // экране ей остаётся минимум 180 px. На коротком visualViewport (клавиатура)
  // минимум уступает место, иначе композер вылезал бы на навигацию.
  min-block-size: min(calc(var(--touch-target) * 4 + var(--space-1)), 35%);
}

.agent-chats {
  flex: 0 0 auto;
}

.is-panel .agent-composer {
  margin: var(--space-3) var(--space-4);
}

.is-section .agent-composer {
  flex: 0 0 auto;
  margin-inline: var(--panel-padding);
  // Один зазор до навигации: нижний padding секции уже содержит её высоту
  // и --board-dock-end. Второй margin снизу давал двойной зазор.
  margin-block-end: 0;
}

@include mobile {
  .agent-chip {
    min-height: var(--touch-target);
  }

  .agent-head-actions {
    :deep(.app-button) {
      min-height: var(--touch-target);
      min-width: var(--touch-target);
    }
  }

  .is-section .agent-thread {
    // На телефоне лента не уходит под палец: композер отдельным островом.
    padding-block-end: var(--space-2);
  }
}

@keyframes agent-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 12%, transparent);
  }

  50% {
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--color-accent) 22%, transparent);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-chip {
    transition: none;
  }

  .panel-head-dot {
    animation: none;
  }
}
</style>
