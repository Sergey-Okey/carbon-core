<template>
  <Teleport to="body">
    <Transition name="sheet-backdrop">
      <button
        v-if="isSurfaceActive"
        type="button"
        class="sheet-backdrop"
        aria-label="Закрыть агента"
        @click="emit('close')"
      />
    </Transition>

    <Transition name="agent-widget" appear>
      <!--
        Порядок DOM = порядок фокуса: композер → чипы → тред → вкладки чатов →
        кнопки шапки → закрытие. Визуальный порядок (шапка сверху, композер
        снизу) задаёт flex order в стилях блоков.
      -->
      <form
        v-if="isSurfaceActive"
        ref="shellRef"
        class="agent-shell"
        :class="{
          'is-anchored': isAnchored,
          'is-resizing': isResizing,
          'is-swiping': isSwiping,
          'is-busy': typing || pending,
        }"
        :style="shellStyle"
        role="dialog"
        aria-modal="true"
        aria-label="Агент"
        @submit.prevent="submit"
        @click.stop
        @keydown="handleShellKeydown"
      >
        <!-- Ресайз — полоска по центру верхней кромки: тянем вверх/вниз = высота,
        влево/вправо = ширина, угол панели остаётся просто дугой. type="button"
        обязателен — shell это <form>. Двумерному сепаратору не соответствует ни одна
        валидная aria-orientation, поэтому обе оси объявлены в aria-valuetext. -->
        <button
          v-if="isAnchored"
          type="button"
          class="agent-resize"
          role="separator"
          data-cursor="precision"
          :aria-orientation="undefined"
          aria-label="Изменить размер агента"
          :aria-valuenow="Math.round(panelExtent.w)"
          :aria-valuemin="Math.round(resizeBounds.minW)"
          :aria-valuemax="Math.round(resizeBounds.maxW)"
          :aria-valuetext="`Ширина ${Math.round(panelExtent.w)}, высота ${Math.round(panelExtent.h)}`"
          @pointerdown="onResizeStart"
          @pointermove="onResizeMove"
          @pointerup="onResizeEnd"
          @pointercancel="onResizeEnd"
          @keydown="onResizeKeydown"
          @dblclick="resetSize"
        >
          <span class="agent-resize__bar" aria-hidden="true" />
        </button>

        <AgentComposer
          ref="composerRef"
          v-model="request"
          :placeholder="composerPlaceholder"
          :busy="pending || typing"
          @submit="submit"
        />

        <!-- Быстрые действия над композером: ряд в одном месте всегда.
        В режиме чтения чипов два — правку панель не обещает. -->
        <div class="agent-actions" role="group" aria-label="Быстрые действия">
          <button
            v-for="hint in suggestions"
            :key="hint"
            type="button"
            class="agent-chip"
            :disabled="pending || typing"
            @click="submitHint(hint)"
          >
            {{ hint }}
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

        <header
          class="agent-head"
          @pointerdown="onSheetDragStart"
          @pointermove="onSheetDragMove"
          @pointerup="onSheetDragEnd"
          @pointercancel="onSheetDragEnd"
          @click="onSheetHeadClick"
        >
          <div class="agent-handle" aria-hidden="true" />
          <div class="panel-head-text">
            <h3>Агент</h3>
            <!-- Единственное место статуса: строка состояния + строка контекста
            доски (маркер, имя, плашка «только чтение»). -->
            <p class="panel-head-note">
              <span v-if="typing || pending" class="panel-head-dot" aria-hidden="true" />{{ statusNote }}
            </p>
            <div
              class="panel-head-board"
              role="group"
              aria-label="Текущая доска"
              :style="{ '--board-mark': boardMark }"
            >
              <span class="panel-head-board__dot" aria-hidden="true" />
              <span class="panel-head-board__name">{{ activeBoardName }}</span>
              <span v-if="!boardWritable" class="panel-head-board__mode">только чтение</span>
            </div>
          </div>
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
              type="button"
              variant="ghost"
              icon-only
              aria-label="Закрыть агента"
              @click="emit('close')"
            >
              <X :size="20" />
            </AppButton>
          </div>
        </header>
      </form>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { Plus, X } from 'lucide-vue-next'
import type { AiEntityRef, AiMemoryEntry } from '~/types/ai.types'
import { useAiAgent } from '~/composables/useAiAgent'
import { linksFromQuotedTitles, stripPublicFallbackNotice } from '~/utils/ai/chat'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const uiStore = useUIStore()
const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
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
const shellRef = ref<HTMLElement | null>(null)

const isSurfaceActive = ref(true)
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

// Быстрые действия: три утверждённых чипа. В режиме чтения — два вопроса:
// чип про привычку обещает правку, которую панель не применит.
const suggestions = computed(() =>
  boardWritable.value
    ? ['Что сделать сегодня?', 'Привычка читать 20 минут', 'Что на доске?']
    : ['План на сегодня?', 'Что на доске?']
)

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

const waitingNote = computed(() => (status.value === 'applying' ? STATUS_APPLYING : STATUS_THINKING))

const composerPlaceholder = computed(() =>
  boardWritable.value ? 'Цель или вопрос…' : 'Спроси о доске…'
)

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

const showEmpty = computed(
  () => !memory.value.length && !liveRequest.value && !pending.value && !liveError.value
)

const activeBoardName = computed(() => branchesStore.getActiveBoard()?.name || 'Рабочее пространство')
// Цвет маркера активной доски — тот же токен --board-mark, что у вкладок BoardTabs.
const boardMark = computed(() => branchesStore.getActiveBoard()?.markerColor || 'var(--color-accent)')
const boardWritable = computed(() => {
  const board = branchesStore.getActiveBoard()
  return !board?.shared || board.role === 'owner' || board.role === 'editor'
})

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
  return streamId.value === id && streamed.value !== thread.value.find((row) => row.id === id)?.text
}

function visibleText(row: ChatRow) {
  if (row.role === 'assistant' && streamId.value === row.id && streamed.value) return streamed.value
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

function isMobileViewport() {
  return import.meta.client && window.matchMedia('(max-width: 767px)').matches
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

function openLink(link: AiEntityRef) {
  if (link.kind === 'task') {
    uiStore.navigateToTarget({ kind: 'task', id: link.id })
    emit('close')
    return
  }
  if (link.kind !== 'branch' && link.kind !== 'milestone') return
  if (isMobileViewport()) {
    const taskId = firstTaskId(link)
    if (taskId) uiStore.navigateToTarget({ kind: 'task', id: taskId })
    else uiStore.setActiveNav('tasks')
    emit('close')
    return
  }
  uiStore.navigateToTarget({ kind: link.kind, id: link.id })
  emit('close')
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
  nextTick(() => composerRef.value?.focus())
}

function onSelectChat(chatId: string) {
  if (pending.value || typing.value) return
  if (chatId === activeChatId.value) return
  selectChat(chatId)
}

watch(
  () => uiStore.aiDraft,
  (draft) => {
    if (!draft || pending.value) return
    request.value = uiStore.consumeAiDraft()
    nextTick(() => void submit())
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
    // никогда не сравнится с концом строки и aria-busy залипнет.
    const text = thread.value.find((row) => row.id === id)?.text || ''
    if (typing.value) {
      heldRowId.value = id
      queuedStream = { id, text }
      return
    }
    startStream(id, text)
  }
)

function handleDocumentClick(event: MouseEvent) {
  if (!import.meta.client || isMobileViewport()) return
  const target = event.target as Node
  if (shellRef.value?.contains(target)) return
  const trigger = document.querySelector('.header-agent-button')
  if (trigger?.contains(target)) return
  emit('close')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

function syncBodyLock(locked: boolean) {
  if (!import.meta.client) return
  document.body.style.overflow = locked && isMobileViewport() ? 'hidden' : ''
}

// ── Фокус: ловушка внутри диалога и возврат триггеру ────────────────────────
// При открытии фокус уходит в композер, Tab ходит по порядку DOM (он совпадает
// с порядком фокуса: композер → чипы → тред → вкладки → шапка), Escape и
// закрытие возвращают фокус кнопке-пилюле (или кнопке шапки), а не body.
let openerElement: HTMLElement | null = null

function rememberOpener() {
  if (!import.meta.client) return
  const active = document.activeElement
  openerElement = active instanceof HTMLElement && active !== document.body ? active : null
}

function restoreOpenerFocus() {
  if (!import.meta.client) return
  // .board-controls-agent и .header-agent-button — дивы-обёртки без tabindex:
  // focus() на них молча уходит в body и клавиатура теряет место возврата.
  // Ищем настоящую кнопку внутри обёртки (AppButton рендерит <button>).
  const target =
    openerElement && openerElement.isConnected
      ? openerElement
      : document.querySelector<HTMLElement>(`${AGENT_PILL_SELECTOR} button`) ??
        document.querySelector<HTMLElement>('.header-agent-button button')
  target?.focus()
  openerElement = null
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

function trapFocus(event: KeyboardEvent) {
  const root = shellRef.value
  if (!root) return
  const focusables = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  if (!focusables.length) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement as HTMLElement | null
  if (event.shiftKey && (active === first || active === null)) {
    last.focus()
    event.preventDefault()
  } else if (!event.shiftKey && active === last) {
    first.focus()
    event.preventDefault()
  }
}

function handleShellKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key === 'Tab') trapFocus(event)
}

// ── Якорь панели над пилюлей агента ─────────────────────────────────────────
// Кнопка вызова живёт в нижнем тулбаре доски (BoardControls → .board-controls-agent),
// поэтому панель привязываем к фактическому прямоугольнику пилюли. Если пилюли в DOM
// нет (страницы не-доски, мобильная шторка) — откат к прежному креплению «вверху справа».
const AGENT_PILL_SELECTOR = '.board-controls-agent'
const AGENT_TOOLBAR_SELECTOR = '.board-controls-shell'
// Грип в верхнем левом углу: стрелки растят панель, каждая ось отдельно —
// вверх/вниз задаёт высоту, влево/вправо ширину.
const RESIZE_KEY_VECTORS: Record<string, { w: number; h: number }> = {
  ArrowUp: { w: 0, h: 1 },
  ArrowLeft: { w: 1, h: 0 },
  ArrowDown: { w: 0, h: -1 },
  ArrowRight: { w: -1, h: 0 },
}

const anchor = ref<{ end: number; bottom: number } | null>(null)
const isResizing = ref(false)
const isSwiping = ref(false)
const dragSize = ref<{ w: number; h: number } | null>(null)
const viewportStamp = ref(0)
let anchorFrame = 0
let resizeOrigin: { x: number; y: number; w: number; h: number } | null = null
let resizeHandle: HTMLElement | null = null
let resizeCaptured = true
let layoutObserver: MutationObserver | null = null
// Отдельный наблюдатель «пока тулбар не смонтировался»: доска приходит лениво
// (LazyBranchFlow), и один rAF после навигации её ещё не видит.
let bootObserver: MutationObserver | null = null
let boxObserver: ResizeObserver | null = null
let observedToolbar: Element | null = null
let cancelExtentRecheck: (() => void) | null = null

const isAnchored = computed(() => anchor.value !== null)

function tokenPx(name: string, fallback: number, source?: HTMLElement | null) {
  if (!import.meta.client) return fallback
  const element = source ?? document.documentElement
  const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

function clampSize(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

const resizeBounds = computed(() => {
  void viewportStamp.value
  const edge = tokenPx('--space-4', 16)
  const minW = tokenPx('--agent-min-w', 300, shellRef.value)
  const minH = tokenPx('--agent-min-h', 320, shellRef.value)
  const capW = tokenPx('--agent-max-w', 560, shellRef.value)
  if (!import.meta.client) return { minW, minH, maxW: capW, maxH: minH }
  const bottom = anchor.value?.bottom ?? tokenPx('--overlay-offset-top', 72) + edge
  return {
    minW,
    minH,
    maxW: Math.max(minW, Math.min(capW, window.innerWidth - 2 * edge)),
    maxH: Math.max(minH, window.innerHeight - bottom - tokenPx('--space-8', 32)),
  }
})

const storedSize = computed(() => {
  // Пока тянем грип, размер живёт в локальном ref: писать в персистентный store
  // на каждый pointermove — значит долбить localStorage 60 раз в секунду.
  const stored = (isResizing.value ? dragSize.value : null) || uiStore.agentPanelSize
  if (!stored) return null
  const bounds = resizeBounds.value
  return {
    w: Math.round(clampSize(stored.w, bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(stored.h, bounds.minH, bounds.maxH)),
  }
})

const panelExtent = computed(() => {
  // getBoundingClientRect не реактивен, а размер по умолчанию живёт в CSS. Без
  // связи со stamp сброс (Home/двойной клик) оставлял aria-valuenow со старыми
  // числами, хотя панель уже вернулась к 380x480.
  void viewportStamp.value
  if (storedSize.value) return storedSize.value
  const shell = shellRef.value
  if (!import.meta.client || !shell) return { w: resizeBounds.value.minW, h: resizeBounds.value.minH }
  const rect = shell.getBoundingClientRect()
  return { w: Math.round(rect.width), h: Math.round(rect.height) }
})

const shellStyle = computed(() => {
  const style: Record<string, string> = {}
  if (anchor.value) {
    style['--agent-anchor-end'] = `${anchor.value.end}px`
    style['--agent-anchor-bottom'] = `${anchor.value.bottom}px`
  }
  if (storedSize.value) {
    style['--agent-w'] = `${storedSize.value.w}px`
    style['--agent-h'] = `${storedSize.value.h}px`
  }
  return style
})

function trackToolbar(toolbar: Element | null) {
  if (toolbar && observedToolbar === toolbar) return
  observedToolbar = toolbar
  layoutObserver?.disconnect()
  boxObserver?.disconnect()
  if (!toolbar) {
    bootObserver?.observe(document.body, { childList: true, subtree: true })
    return
  }
  // Тулбар на месте — шум по всему body больше не нужен, следим только за ним:
  // он разворачивается классом (.board-controls-extra.is-open) и меняет ширину,
  // пилюля сдвигается, панель едет за ней.
  bootObserver?.disconnect()
  layoutObserver?.observe(toolbar, {
    attributes: true,
    attributeFilter: ['class', 'style'],
    childList: true,
    subtree: true,
  })
  boxObserver?.observe(toolbar)
}

function syncAgentAnchor() {
  if (!import.meta.client) return
  const pill = isMobileViewport() ? null : document.querySelector<HTMLElement>(AGENT_PILL_SELECTOR)
  const rect = pill?.getBoundingClientRect()
  if (!pill || !rect || !rect.width || !rect.height) {
    // Пилюли нет (мобильная шторка, страница не-доски): ничего не пересчитываем
    // и не трогаем viewportStamp — иначе каждая мутация DOM гоняет бы весь
    // кластер computed-размеров ради ничего.
    if (anchor.value) {
      anchor.value = null
      viewportStamp.value += 1
    }
    trackToolbar(null)
    return
  }
  const edge = tokenPx('--space-4', 16)
  const next = {
    end: Math.max(edge, Math.round(window.innerWidth - rect.right)),
    bottom: Math.round(window.innerHeight - rect.top + tokenPx('--space-2', 8)),
  }
  const current = anchor.value
  if (!current || current.end !== next.end || current.bottom !== next.bottom) {
    anchor.value = next
    viewportStamp.value += 1
  }
  trackToolbar(pill.closest(AGENT_TOOLBAR_SELECTOR) ?? pill.parentElement)
}

function scheduleAnchorSync() {
  if (!import.meta.client || anchorFrame) return
  anchorFrame = window.requestAnimationFrame(() => {
    anchorFrame = 0
    syncAgentAnchor()
  })
}

function startAnchorTracking() {
  if (!import.meta.client) return
  layoutObserver ??= new MutationObserver(scheduleAnchorSync)
  bootObserver ??= new MutationObserver(scheduleAnchorSync)
  boxObserver ??= 'ResizeObserver' in window ? new ResizeObserver(scheduleAnchorSync) : null
  window.addEventListener('resize', scheduleAnchorSync)
  syncAgentAnchor()
}

function stopAnchorTracking() {
  if (!import.meta.client) return
  if (anchorFrame) {
    window.cancelAnimationFrame(anchorFrame)
    anchorFrame = 0
  }
  layoutObserver?.disconnect()
  bootObserver?.disconnect()
  boxObserver?.disconnect()
  observedToolbar = null
  resizeHandle = null
  window.removeEventListener('pointerup', onResizeEnd)
  window.removeEventListener('pointercancel', onResizeEnd)
  clearSheetDrag()
  window.removeEventListener('resize', scheduleAnchorSync)
  resizeOrigin = null
  dragSize.value = null
  isResizing.value = false
  cancelExtentRecheck?.()
}

function onResizeStart(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.currentTarget as HTMLElement | null
  resizeHandle = target
  resizeOrigin = {
    x: event.clientX,
    y: event.clientY,
    w: panelExtent.value.w,
    h: panelExtent.value.h,
  }
  resizeCaptured = true
  isResizing.value = true
  if (target?.setPointerCapture) {
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      // Захват не выдан (указатель уже отпущен) — тянем за счёт слушателей кнопки.
      resizeCaptured = false
    }
  }
  // Страховка на случай, когда указатель отпустили вне грипа и захвата нет:
  // без этого isResizing залипал бы до следующего pointerdown.
  window.addEventListener('pointerup', onResizeEnd)
  window.addEventListener('pointercancel', onResizeEnd)
}

function onResizeMove(event: PointerEvent) {
  if (!resizeOrigin) return
  const bounds = resizeBounds.value
  dragSize.value = {
    w: Math.round(clampSize(resizeOrigin.w + (resizeOrigin.x - event.clientX), bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(resizeOrigin.h + (resizeOrigin.y - event.clientY), bounds.minH, bounds.maxH)),
  }
  event.preventDefault()
}

function onResizeEnd(event: PointerEvent) {
  if (!resizeOrigin) return
  window.removeEventListener('pointerup', onResizeEnd)
  window.removeEventListener('pointercancel', onResizeEnd)
  if (resizeCaptured && resizeHandle?.hasPointerCapture?.(event.pointerId)) {
    resizeHandle.releasePointerCapture(event.pointerId)
  }
  resizeHandle = null
  resizeOrigin = null
  if (dragSize.value) uiStore.setAgentPanelSize(dragSize.value)
  dragSize.value = null
  isResizing.value = false
  // Запись в стор могла не состояться (санитайзер) или клампнуться живым
  // коридором — aria должна показывать фактический размер, а не тот, что тянули.
  scheduleExtentRecheck()
}

function onResizeKeydown(event: KeyboardEvent) {
  if (event.key === 'Home') {
    resetSize()
    event.preventDefault()
    return
  }
  const vector = RESIZE_KEY_VECTORS[event.key]
  if (!vector) return
  const step = tokenPx('--space-2', 8)
  const bounds = resizeBounds.value
  const current = panelExtent.value
  uiStore.setAgentPanelSize({
    w: Math.round(clampSize(current.w + vector.w * step, bounds.minW, bounds.maxW)),
    h: Math.round(clampSize(current.h + vector.h * step, bounds.minH, bounds.maxH)),
  })
  event.preventDefault()
}

function resetSize() {
  uiStore.setAgentPanelSize(null)
  scheduleExtentRecheck()
}

// После сброса размер ещё анимируется (transition на inline/block-size), поэтому
// замер в том же кадре даёт старую ширину. Перезамеряем по transitionend, а если
// перехода нет (prefers-reduced-motion) — по таймеру, равному --duration-normal
// (число из `300ms` совпадает с миллисекундами, поэтому parseFloat подходит).
function scheduleExtentRecheck() {
  if (!import.meta.client) return
  cancelExtentRecheck?.()
  const shell = shellRef.value
  const recheck = () => {
    cancelExtentRecheck?.()
    viewportStamp.value += 1
  }
  const onTransitionEnd = (event: Event) => {
    const name = (event as TransitionEvent).propertyName
    if (name === 'inline-size' || name === 'block-size') recheck()
  }
  const timer = window.setTimeout(recheck, tokenPx('--duration-normal', 300) + 80)
  shell?.addEventListener('transitionend', onTransitionEnd)
  cancelExtentRecheck = () => {
    window.clearTimeout(timer)
    shell?.removeEventListener('transitionend', onTransitionEnd)
    cancelExtentRecheck = null
  }
}

// ── Свайп вниз: закрытие мобильной шторки за шапку ──────────────────────────
// На десктопе панель закрывается кнопкой, Escape и кликом мимо; у шторки те
// же пути плюс жест — тянем вниз за шапку. Порог смещения берём из токена
// отступа (не магическое число), тяга вверх шторку не двигает, а случайный
// тап по шапке смещения не даёт вовсе. Смещение рисуем императивно: на каждый
// pointermove перезаписывать реактивный style — это 60 патчей в секунду
// через computed, а реактивность здесь нужна только классу (гасим transition).
const SHEET_CLOSE_DISTANCE_TOKEN = '--space-12'
const SHEET_CLOSE_MIN_DISTANCE = 48

let sheetDrag: { pointerId: number; startY: number; offset: number } | null = null
let sheetGrabbed: HTMLElement | null = null
let sheetCaptured = true
let sheetSwipeClosed = false

function clearSheetDrag(event?: PointerEvent) {
  window.removeEventListener('pointerup', onSheetDragEnd)
  window.removeEventListener('pointercancel', onSheetDragEnd)
  if (
    event !== undefined &&
    sheetCaptured &&
    sheetGrabbed?.hasPointerCapture?.(event.pointerId)
  ) {
    sheetGrabbed.releasePointerCapture(event.pointerId)
  }
  sheetGrabbed = null
  sheetDrag = null
  isSwiping.value = false
  // Инлайн-смещение снимаем до emit: иначе leave-переход стартовал бы от
  // пальца, а не от родного положения шторки.
  if (shellRef.value) shellRef.value.style.transform = ''
}

function onSheetDragStart(event: PointerEvent) {
  if (!import.meta.client || !isMobileViewport()) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.currentTarget as HTMLElement | null
  // Палец сел на кнопку шапки — это кнопка, жест из-под неё не начинаем.
  if ((event.target as HTMLElement | null)?.closest('button')) return
  if (!target || !shellRef.value) return
  sheetSwipeClosed = false
  sheetDrag = { pointerId: event.pointerId, startY: event.clientY, offset: 0 }
  sheetGrabbed = target
  sheetCaptured = true
  isSwiping.value = true
  if (target.setPointerCapture) {
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      // Захват не выдан (указатель уже отпущен) — дотягиваем за счёт window.
      sheetCaptured = false
    }
  }
  // Страховка: палец отпустили вне шапки и захвата нет.
  window.addEventListener('pointerup', onSheetDragEnd)
  window.addEventListener('pointercancel', onSheetDragEnd)
}

function onSheetDragMove(event: PointerEvent) {
  if (!sheetDrag || sheetDrag.pointerId !== event.pointerId) return
  sheetDrag.offset = Math.max(0, event.clientY - sheetDrag.startY)
  if (sheetDrag.offset > 0) event.preventDefault()
  // Под reduced-motion смещение не показываем: жест всё равно закроет по
  // порогу, но без «прыгающей» шторки.
  if (prefersReducedMotion() || !shellRef.value) return
  shellRef.value.style.transform = `translateY(${Math.round(sheetDrag.offset)}px)`
}

function onSheetDragEnd(event: PointerEvent) {
  if (!sheetDrag || sheetDrag.pointerId !== event.pointerId) return
  const offset = sheetDrag.offset
  clearSheetDrag(event)
  if (offset < tokenPx(SHEET_CLOSE_DISTANCE_TOKEN, SHEET_CLOSE_MIN_DISTANCE, shellRef.value)) return
  sheetSwipeClosed = true
  emit('close')
}

// Клик, синтезированный сразу после закрывающего свайпа, не должен второй раз
// дёрнуть close — у свайпа единственный обработчик закрытия.
function onSheetHeadClick(event: MouseEvent) {
  if (!sheetSwipeClosed) return
  sheetSwipeClosed = false
  event.preventDefault()
  event.stopPropagation()
}

watch(() => uiStore.activeNav, scheduleAnchorSync)
watch(() => branchesStore.activeBoardId, scheduleAnchorSync)

onMounted(() => {
  isSurfaceActive.value = true
  rememberOpener()
  startAnchorTracking()
  nextTick(() => composerRef.value?.focus())
})

onActivated(() => {
  isSurfaceActive.value = true
  rememberOpener()
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  syncBodyLock(true)
  startAnchorTracking()
  nextTick(() => composerRef.value?.focus())
})

onDeactivated(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  syncBodyLock(false)
  stopAnchorTracking()
  restoreOpenerFocus()
})

onUnmounted(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  syncBodyLock(false)
  stopAnchorTracking()
  stopStream()
  stopTypingTimer()
  restoreOpenerFocus()
})
</script>

<style scoped lang="scss">
// Панель агента v2: композиция Кисти — форма-остров с единственной строкой
// статуса в шапке, лента-лог и карточка результата. Только существующие
// токены: цвета, отступы, радиусы, тени; выразительность — типографика,
// слои стекла, тени и dot-matrix, а не новые цвета.

.agent-shell {
  // Лимиты ресайза читает скрипт через getComputedStyle — числа живут здесь.
  --agent-min-w: 320px;
  --agent-min-h: 360px;
  --agent-max-w: 560px;

  // Усиленный блюр: панель висит над доской, фон должен уходить в глубину.
  --glass-filter: blur(28px) saturate(1.4);

  @include glass;

  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-block-end: auto;
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  display: flex;
  flex-direction: column;
  inline-size: var(--agent-w, min(420px, calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))));
  block-size: var(--agent-h, min(600px, calc(100dvh - var(--overlay-offset-block) - env(safe-area-inset-bottom, 0px))));
  margin: 0;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 62%, transparent);
  color: var(--color-text-primary);
  box-shadow: var(--shadow-lg);
  transition:
    inline-size var(--transition-standard),
    block-size var(--transition-standard);
}

// Тонкая световая кромка поверх стекла: без неё панель сливается с доской.
.agent-shell::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  border: 1px solid color-mix(in srgb, var(--color-text-primary) 13%, transparent);
  pointer-events: none;
}

// Пилюля-агент живёт в нижнем тулбаре доски: на десктопе и планшете панель
// привязана к её прямоугольнику (переменные публикует скрипт) и растёт вверх.
@include desktop {
  .agent-shell.is-anchored {
    inset-block-start: auto;
    inset-block-end: calc(var(--agent-anchor-bottom, var(--overlay-offset-top)) + env(safe-area-inset-bottom, 0px));
    inset-inline-end: max(var(--agent-anchor-end, var(--space-4)), var(--space-4), env(safe-area-inset-right, 0px));
    inline-size: min(
      var(--agent-w, min(400px, 100dvw - 2 * var(--space-4))),
      calc(100dvw - var(--space-4) - var(--agent-anchor-end, var(--space-4)))
    );
    block-size: min(
      var(--agent-h, min(600px, 100dvh - var(--overlay-offset-block))),
      calc(100dvh - var(--agent-anchor-bottom, var(--overlay-offset-top)) - var(--space-4))
    );
  }

  // Ручка ресайза: видимая полоска узкая, зона попадания — по WCAG 2.5.8.
  .agent-resize {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 50%;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--space-12);
    height: var(--space-7);
    padding: 0;
    border: none;
    background: transparent;
    transform: translateX(-50%);
    cursor: ns-resize;
    touch-action: none;
    transition: outline-color var(--transition-standard);

    @media (pointer: coarse) {
      height: var(--space-11);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: -2px;
      border-radius: var(--radius-full);
    }
  }

  .agent-resize__bar {
    width: var(--space-9);
    height: var(--space-1);
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-text-secondary) 70%, transparent);
    transition: background-color var(--transition-standard);
  }

  .agent-resize:hover .agent-resize__bar,
  .agent-resize:focus-visible .agent-resize__bar {
    background: var(--color-accent);
  }
}

.agent-shell.is-resizing {
  transition: none;
  user-select: none;
}

// На время свайпа гасим transition и выделение текста: шторка едет за пальцем,
// а не догоняет его по кривой, и за шапку тянем не выделяя слова.
.agent-shell.is-swiping {
  transition: none;
  user-select: none;
}

// Шапка: заголовок + единственная строка статуса + строка контекста доски.
// Визуально первая (order: 1), в DOM последняя — так держится порядок фокуса.
.agent-head {
  @include panel-head;

  position: relative;
  z-index: 1;
  order: 1;
}

// Вторичный текст поверх стекла. Микс `panel-head` красит строку статуса в
// --color-text-muted: замер пикселями 3.00:1 на десктопе и 2.53–2.60:1 в
// шторке (фон там просветляет до rgb(37–41), где даже --color-text-secondary
// даёт 4.32:1). Токены править нельзя, поэтому инк поднимаем миксом двух
// существующих токенов: 70 % secondary + 30 % primary → 5.9:1 на худшем
// просвете в тёмной теме и 9.3:1 в светлой (6.19–6.52 не падают).
.agent-head .panel-head-note {
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
}

.agent-handle {
  position: absolute;
  inset-block-start: var(--space-1);
  inset-inline-start: 50%;
  width: var(--space-8);
  height: 1px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-secondary) 45%, transparent);
  transform: translateX(-50%);
}

.panel-head-text {
  h3 {
    @include text-ellipsis;
  }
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

.agent-shell.is-busy .panel-head-dot {
  animation: agent-pulse 1.4s var(--ease-standard) infinite;
}

// Контекст доски: маркер (тот же --board-mark, что у вкладок BoardTabs),
// имя и плашка режима.
.panel-head-board {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  margin-block-start: 1px;
}

.panel-head-board__dot {
  width: var(--space-2);
  height: var(--space-2);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--board-mark, var(--color-accent));
}

.panel-head-board__name {
  @include text-ellipsis;

  // Голый secondary на просветлённой шторке — 4.16:1 (замер #58), тот же
  // инк-микс, что у строки статуса выше.
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

// Плашка режима чтения — граница и приглушённый текст, без нового цвета.
.panel-head-board__mode {
  flex: 0 0 auto;
  padding: 1px var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);

  // В демо-состоянии не замерялась (доска запись разрешает), но лежит на том
  // же стекле, что и имя доски: тот же инк, чтобы не возвращаться к 2.6:1.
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

.sheet-backdrop {
  display: none;
}

// Быстрые действия: ряд переносится, а не уходит в горизонтальный скролл —
// все чипы видны целиком при любой ширине панели.
.agent-actions {
  position: relative;
  z-index: 1;
  order: 4;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-width: 0;
  padding: 0 var(--panel-padding) var(--space-2);
}

.agent-chip {
  flex: 0 0 auto;
  max-width: 15rem;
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

// Мобильный режим: панель превращается в шторку снизу, фон притемняется.
@include mobile {
  .sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: calc(var(--z-dropdown) - 1);
    display: block;
    border: none;
    background: color-mix(in srgb, var(--color-bg) 55%, transparent);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
    cursor: pointer;
  }

  .agent-shell {
    inset-block-end: 0;
    inset-inline: 0;
    inline-size: 100%;
    block-size: min(var(--agent-h, 88dvh), 88dvh);
    border-end-start-radius: 0;
    border-end-end-radius: 0;
    border-block-end: none;
  }

  .agent-head {
    padding-block-start: var(--space-4);

    // Жест «вниз за шапку» забираем себе: без этого браузер считает вертикаль
    // системным паном и прервёт pointer-последовательность до порога.
    touch-action: none;
  }

  // Композер шторки не должен липнуть к safe-area нижнего края телефона.
  .agent-composer {
    margin-block-end: max(var(--space-3), env(safe-area-inset-bottom, 0px));
  }

  // На пальце чип обязан быть не ниже 44 px: это контрол, а не подпись.
  .agent-chip {
    min-height: var(--touch-target);
  }

  // Кнопки шапки — тоже цели пальца.
  .agent-head-actions {
    :deep(.app-button) {
      min-height: var(--touch-target);
      min-width: var(--touch-target);
    }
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
  .agent-shell,
  .agent-chip {
    transition: none;
  }

  .panel-head-dot {
    animation: none;
  }
}

.agent-widget-enter-active,
.agent-widget-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.agent-widget-enter-from,
.agent-widget-leave-to {
  opacity: 0;
  transform: translateY(var(--space-4));
}

.sheet-backdrop-enter-active,
.sheet-backdrop-leave-active {
  transition: opacity var(--transition-standard);
}

.sheet-backdrop-enter-from,
.sheet-backdrop-leave-to {
  opacity: 0;
}

// Шторка и появление панели не анимируются при reduced-motion.
@media (prefers-reduced-motion: reduce) {
  .agent-widget-enter-active,
  .agent-widget-leave-active,
  .sheet-backdrop-enter-active,
  .sheet-backdrop-leave-active {
    transition: none;
  }
}
</style>
