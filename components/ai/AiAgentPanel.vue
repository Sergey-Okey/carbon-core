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
      
      <form
        v-if="isSurfaceActive"
        ref="shellRef"
        class="agent-shell"
        :class="{ 'is-anchored': isAnchored, 'is-resizing': isResizing }"
        :style="shellStyle"
        role="dialog"
        aria-modal="true"
        aria-label="Агент"
        @submit.prevent="submit"
        @click.stop
        @keydown.esc.prevent="emit('close')"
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
          :aria-valuetext="`Ширина ${Math.round(panelExtent.w)}, высота ${Math.round(panelExtent.h)} пикселей`"
          @pointerdown="onResizeStart"
          @pointermove="onResizeMove"
          @pointerup="onResizeEnd"
          @pointercancel="onResizeEnd"
          @keydown="onResizeKeydown"
          @dblclick="resetSize"
        >
          <span class="agent-resize__bar" aria-hidden="true" />
        </button>
        <header class="agent-head">
          <div class="agent-handle" aria-hidden="true" />
          <span class="agent-mark" aria-hidden="true"><Sparkles :size="17" /></span>
          <div class="panel-head-text">
            <h3>Агент</h3>
            <p class="panel-head-note">{{ statusNote }}</p>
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

        <div class="agent-panel">
      <div class="agent-status" role="group" aria-label="Контекст агента">
        <span class="agent-status__mark" :style="{ '--board-mark': boardMark }" aria-hidden="true" />
        <span class="agent-status__board">
          <GitBranch :size="13" aria-hidden="true" />
          <span>{{ activeBoardName }}</span>
        </span>
        <span class="agent-status__mode" :class="{ 'is-readonly': !boardWritable }">
          <Check v-if="boardWritable" :size="12" aria-hidden="true" />
          {{ boardWritable ? 'можно менять' : 'только чтение' }}
        </span>
      </div>
      <div v-if="chats.length > 1 || memory.length" class="agent-chats" role="tablist" aria-label="Чаты">
        <button
          v-for="chat in chats"
          :key="chat.id"
          type="button"
          class="agent-chat-tab"
          role="tab"
          :aria-selected="chat.id === activeChatId"
          :class="{ active: chat.id === activeChatId }"
          :disabled="pending || typing"
          @click="onSelectChat(chat.id)"
        >
          <span class="agent-chat-tab__title">{{ chat.title }}</span>
        </button>
      </div>

      <div ref="threadRef" class="agent-thread" role="log" aria-live="polite" aria-relevant="additions">
        <div v-if="showEmpty" class="agent-empty">
          <div class="agent-empty__icon"><Sparkles :size="22" /></div>
          <h4>Рабочий план на доске</h4>
          <p>Опишите цель. Я соберу ветку, этапы и связанные задачи с подходящими цветами и описаниями.</p>
          <div class="agent-capabilities" role="group" aria-label="Возможности агента">
            <span><GitBranch :size="14" /> Ветки</span>
            <span><Layers3 :size="14" /> Этапы</span>
            <span><Check :size="14" /> Связи</span>
          </div>
        </div>

        <div
          v-for="row in visibleThread"
          :key="row.id"
          class="agent-row"
          :class="row.role"
        >
          <div class="agent-bubble" :class="{ failed: row.failed }">
            <p class="agent-text">{{ visibleText(row) }}</p>
            <div v-if="row.links?.length && !isStreaming(row.id)" class="agent-links">
              <button
                v-for="link in row.links"
                :key="`${link.kind}-${link.id}`"
                type="button"
                class="agent-link"
                :aria-label="linkAria(link)"
                @click="openLink(link)"
              >
                <span class="agent-link-kind" aria-hidden="true">{{ kindLabel(link) }}</span>
                <span class="agent-link-name">{{ link.label }}</span>
              </button>
            </div>
          </div>
        </div>

        <div v-if="liveRequest" class="agent-row user">
          <div class="agent-bubble">
            <p class="agent-text">{{ liveRequest }}</p>
          </div>
        </div>

        <div v-if="typing" class="agent-row assistant">
          <div class="agent-bubble is-waiting" role="status" aria-label="Агент печатает">
            <span class="agent-typing" aria-hidden="true">
              <i></i>
              <i></i>
              <i></i>
            </span>
          </div>
        </div>

        <div v-if="liveError && !typing" class="agent-row assistant">
          <div class="agent-bubble failed">
            <p class="agent-text">{{ liveError }}</p>
          </div>
        </div>
        </div>

        <!-- Быстрые действия над композером и в пустом состоянии, и в переписке:
        ряд в одном месте всегда, а не «появляется, когда уже не нужен». -->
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

        <div class="agent-composer" :class="{ 'is-waiting': typing }">
          <textarea
            ref="composerRef"
            v-model="request"
            class="agent-input"
            rows="1"
            maxlength="2000"
            placeholder="Цель или вопрос…"
            aria-label="Сообщение агенту"
            @keydown.enter.exact.prevent="submit"
            @input="resizeComposer"
          />
          <AppButton
            type="submit"
            variant="primary"
            icon-only
            :disabled="!canSubmit"
            aria-label="Отправить"
          >
            <ArrowUp :size="18" />
          </AppButton>
        </div>
        </div>
      </form>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ArrowUp, Check, GitBranch, Layers3, Plus, Sparkles, X } from 'lucide-vue-next'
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
const composerRef = ref<HTMLTextAreaElement | null>(null)
const threadRef = ref<HTMLElement | null>(null)
const shellRef = ref<HTMLElement | null>(null)

const isSurfaceActive = ref(true)
const streamId = ref('')
const streamed = ref('')
const shouldStream = ref(false)
const typing = ref(false)
const heldRowId = ref('')
let streamTimer: number | null = null
let typingTimer: number | null = null
let typingUntil = 0
let queuedStream: { id: string; text: string } | null = null

const TYPING_MIN_MS = 700

const suggestions = [
  'Что сделать сегодня?',
  'Разложи цель на ветки и этапы',
  'Добавь привычку читать 20 минут',
]

const statusNote = computed(() => {
  if (status.value === 'thinking' || typing.value) return 'Думает и уточняет детали'
  if (status.value === 'applying') return 'Меняет доску на глазах'
  return 'Доска, задачи и привычки'
})

type ChatRow = {
  id: string
  role: 'user' | 'assistant'
  text: string
  links?: AiEntityRef[]
  failed?: boolean
}

const showEmpty = computed(
  () => !memory.value.length && !liveRequest.value && !pending.value && !liveError.value
)

const canSubmit = computed(
  () => request.value.trim().length > 1 && !pending.value && !typing.value
)

const activeBoardName = computed(() => branchesStore.getActiveBoard()?.name || 'Рабочее пространство')
// Цвет маркера активной доски — тот же токен --board-mark, что у вкладок BoardTabs.
const boardMark = computed(() => branchesStore.getActiveBoard()?.markerColor || 'var(--color-accent)')
const boardWritable = computed(() => {
  const board = branchesStore.getActiveBoard()
  return !board?.shared || board.role === 'owner' || board.role === 'editor'
})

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
    const text = stripPublicFallbackNotice(entry.message)
    rows.push({ id: `u-${entry.at}`, role: 'user', text: entry.request })
    rows.push({
      id: `a-${entry.at}`,
      role: 'assistant',
      text,
      links: entry.links?.length ? entry.links : linksFromQuotedTitles(text, catalog),
    })
  }
  return rows
})

const visibleThread = computed(() =>
  thread.value.filter((row) => row.id !== heldRowId.value)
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

function linkAria(link: AiEntityRef) {
  return `${kindLabel(link)} ${link.label}`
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
    scrollThread()
    if (index >= text.length) stopStream()
  }, 16)
}

function scrollThread() {
  const root = threadRef.value
  if (!root) return
  root.scrollTop = root.scrollHeight
}

// Предельная высота композера — из CSS (max-height), а не из числа в скрипте.
function composerCap(el: HTMLTextAreaElement) {
  const maxHeight = Number.parseFloat(getComputedStyle(el).maxHeight)
  return Number.isFinite(maxHeight) ? maxHeight : Number.POSITIVE_INFINITY
}

// Кадр отложенного роста: новый ввод отменяет предыдущий, иначе два RAF-записа
// одной высоты дерутся между собой.
let composerFrame = 0

function resizeComposer() {
  const el = composerRef.value
  if (!el) return
  // Отмена раньше любого раннего выхода: два `input` в одном макротаске (IME,
  // быстрое удаление, paste) — второй считает «размер не изменился» и выйдет,
  // а уже запланированный кадр с устаревшей высотой применится всё равно.
  if (composerFrame) {
    window.cancelAnimationFrame(composerFrame)
    composerFrame = 0
  }
  const from = el.offsetHeight
  // У textarea `height: auto` = одна строка (по rows), поэтому замер всегда
  // проходит через auto. Переход «px → auto» неинтерполируемый: если его не
  // заглушить, кадр с auto схлопнул бы поле прямо под курсором. На время замера
  // transition выключается, высота возвращается фактической, и только следующим
  // кадром ставится целевая — тогда анимируется от пикселя к пикселю.
  el.style.transition = 'none'
  el.style.height = 'auto'
  const full = el.scrollHeight
  const cap = composerCap(el)
  const target = Math.min(full, cap)
  // Пока поле растёт, содержимое временно выше него — вертикальный скроллбар
  // мигал бы на каждом кадре. Скролл нужен только на упоре в потолок.
  el.style.overflowY = full > cap ? 'auto' : 'hidden'
  el.style.height = `${from}px`
  el.style.transition = ''
  // Принудительный пересчёт: без него «до» для следующего кадра остался бы auto.
  void el.offsetHeight
  if (!Number.isFinite(target) || Math.abs(target - from) < 1) return
  composerFrame = window.requestAnimationFrame(() => {
    composerFrame = 0
    el.style.height = `${target}px`
  })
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
  if (!canSubmit.value) return
  const text = request.value
  request.value = ''
  nextTick(resizeComposer)
  shouldStream.value = true
  const ok = await ask(text)
  if (!ok && !request.value.trim()) {
    request.value = text
    nextTick(resizeComposer)
  }
}

function submitHint(hint: string) {
  request.value = hint
  void submit()
}

function onNewChat() {
  if (pending.value || typing.value) return
  createChat()
  request.value = ''
  liveError.value = ''
  nextTick(() => {
    resizeComposer()
    composerRef.value?.focus()
  })
}

function onSelectChat(chatId: string) {
  if (pending.value || typing.value) return
  if (chatId === activeChatId.value) return
  selectChat(chatId)
  nextTick(scrollThread)
}

watch(
  () => uiStore.aiDraft,
  (draft) => {
    if (!draft || pending.value) return
    request.value = uiStore.consumeAiDraft()
    nextTick(() => {
      resizeComposer()
      void submit()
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
    const text = stripPublicFallbackNotice(memory.value[0]?.message || '')
    if (typing.value) {
      
      heldRowId.value = id
      queuedStream = { id, text }
      return
    }
    startStream(id, text)
  }
)

watch([thread, typing, liveRequest, liveError, streamed], () => {
  nextTick(scrollThread)
})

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

watch(() => uiStore.activeNav, scheduleAnchorSync)
watch(() => branchesStore.activeBoardId, scheduleAnchorSync)

onMounted(() => {
  isSurfaceActive.value = true
  startAnchorTracking()
  nextTick(() => {
    resizeComposer()
    scrollThread()
    composerRef.value?.focus()
  })
})

onActivated(() => {
  isSurfaceActive.value = true
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  syncBodyLock(true)
  startAnchorTracking()
  nextTick(() => {
    resizeComposer()
    scrollThread()
  })
})

onDeactivated(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  syncBodyLock(false)
  stopAnchorTracking()
  
})

onUnmounted(() => {
  isSurfaceActive.value = false
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  syncBodyLock(false)
  stopAnchorTracking()
  stopStream()
  stopTypingTimer()
})
</script>

<style scoped lang="scss">
.agent-shell {
  @include glass;
  // Лимиты ресайза живут как CSS-переменные компонента: скрипт снимает их через
  // getComputedStyle, а не дублирует числа хардкодом.
  --agent-min-w: 300px;
  --agent-min-h: 320px;
  --agent-max-w: 560px;
  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-block-end: auto;
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  inline-size: var(--agent-w, min(380px, calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))));
  block-size: var(--agent-h, min(480px, calc(100dvh - var(--overlay-offset-block) - env(safe-area-inset-bottom, 0px))));
  overflow: hidden;
  margin: 0;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--board-toolbar-surface);
  color: var(--color-text-primary);
  box-shadow: none;
  // Тот же язык, что у тулбара доски: glass + --board-toolbar-surface.
  transition:
    inline-size var(--transition-standard),
    block-size var(--transition-standard);
}

// Пилюля-агент живёт в нижнем тулбаре доски, поэтому на десктопе/планшете панель
// привязана к её прямоугольнику (vars публикует скрипт) и растёт вверх-влево.
// env(safe-area-*) и --space-4 не дают краю уехать за экран.
@include desktop {
  .agent-shell.is-anchored {
    inset-block-start: auto;
    inset-block-end: calc(var(--agent-anchor-bottom, var(--overlay-offset-top)) + env(safe-area-inset-bottom, 0px));
    inset-inline-end: max(var(--agent-anchor-end, var(--space-4)), var(--space-4), env(safe-area-inset-right, 0px));
    inline-size: min(
      var(--agent-w, min(380px, 100dvw - 2 * var(--space-4))),
      calc(100dvw - var(--space-4) - var(--agent-anchor-end, var(--space-4)))
    );
    block-size: min(
      var(--agent-h, min(480px, 100dvh - var(--overlay-offset-block))),
      calc(100dvh - var(--agent-anchor-bottom, var(--overlay-offset-top)) - var(--space-4))
    );
  }

  // Полоска-ручка по центру верхней кромки — тот же жест, что у мобильной
  // шторки. Видимая полоска = --space-9 × --space-1, зона попадания выше по
  // WCAG 2.5.8 (28 px на точном указателе, --touch-target на пальце).
  .agent-resize {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 50%;
    z-index: 1;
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
    // --color-text-muted @55% на стекле даёт 1.8:1 в тёмной и 2.4:1 в светлой
    // теме, а полоска — единственный аффорданс ресайза: держим >=3:1 (1.4.11).
    background: color-mix(in srgb, var(--color-text-secondary) 70%, transparent);
    transition: background-color var(--transition-standard);
  }

  .agent-resize:hover .agent-resize__bar,
  .agent-resize:focus-visible .agent-resize__bar {
    background: var(--color-accent);
  }
}

// Пока тянем ручку — размеры мгновенные, иначе панель «догоняет» курсор.
.agent-shell.is-resizing {
  transition: none;
  user-select: none;
}

.agent-head {
  @include panel-head;
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.agent-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  border: var(--ui-border);
  // Оболочка шапки — не nest-shell, вложенного радиуса здесь публиковать
  // некому: `--radius-nested` резолвился бы через наследуемые дефолты от :root.
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-1));
  color: var(--color-accent);
}

.agent-head-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
}

.agent-chats {
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--space-4) var(--space-2);
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.agent-chat-tab {
  flex: 0 0 auto;
  max-width: 9.5rem;
  min-width: 0;
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;

  &.active {
    background: color-mix(in srgb, var(--accent) 14%, var(--color-surface-1));
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.agent-chat-tab__title {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sheet-backdrop {
  display: none;
}

.agent-panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

// Контекст доски — чип в языке тулбара: оболочка на nest-shell, внутренний бейдж
// на nest-item, поэтому радиусы считаются друг от друга, а не из хардкода.
.agent-status {
  @include nest-shell(var(--radius-full), var(--space-1));
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin: var(--space-3) var(--space-4) 0;
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 72%, transparent);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.agent-status__mark {
  flex: 0 0 auto;
  width: var(--space-2);
  height: var(--space-2);
  margin-inline-start: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--board-mark, var(--color-accent));
}

.agent-status__board {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  color: var(--color-text-secondary);

  span {
    min-width: 0;
    @include text-ellipsis;
  }
}

.agent-status__mode {
  @include nest-item;
  flex: 0 0 auto;
  // Бейдж режима прижат к правому краю чипа: иначе полоса статуса выглядит
  // недотянутой, когда имя доски короткое.
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--space-6);
  padding: 0 var(--space-2);
  background: var(--color-surface-2);
  color: var(--color-success);

  &.is-readonly {
    // --color-text-muted на стекле панели даёт 2.66:1 — ниже порога AA для 12px.
    color: var(--color-text-secondary);
  }
}

.agent-handle {
  display: none;
  width: var(--space-9);
  height: var(--space-1);
  margin: 0 auto var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 55%, transparent);
}

.agent-thread {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  padding: var(--space-3) var(--space-4);
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.agent-empty {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: auto;
  margin-bottom: auto;
  min-width: 0;

  h4 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    line-height: var(--leading-tight);
  }

  p {
    @include meta-text;
    overflow-wrap: break-word;
  }
}

.agent-empty__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-11);
  height: var(--space-11);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-2);
  color: var(--color-accent);
}

.agent-capabilities {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);

  span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--control-height-sm);
    padding: 0 var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

// Быстрые действия — горизонтальная полоса над композером, скроллится без
// видимого скроллбара и не тянет за собой доску.
.agent-actions {
  @include hide-scrollbar;
  display: flex;
  flex: 0 0 auto;
  gap: var(--space-2);
  min-width: 0;
  margin: var(--space-2) var(--space-4) 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.agent-chip,
.agent-link {
  min-width: 0;
  max-width: 100%;
  padding: var(--space-2) var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  background: var(--color-surface-1);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.agent-chip {
  @include text-ellipsis;
  flex: 0 0 auto;
  min-height: var(--control-height-sm);
  border-radius: var(--radius-full);
  transition:
    background-color var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard);

  &:hover:not(:disabled) {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.agent-row {
  display: flex;
  min-width: 0;

  &.user {
    justify-content: flex-end;
  }

  &.assistant {
    justify-content: flex-start;
  }
}

.agent-bubble {
  @include nest-shell(var(--radius-lg), var(--space-3));
  width: fit-content;
  max-width: min(100%, 420px);
  min-width: 0;
  background: var(--color-surface-2);
  color: var(--color-text-primary);

  &.failed {
    background: color-mix(in srgb, var(--color-error) 10%, var(--color-surface-2));
  }
}

.agent-row.user .agent-bubble {
  background: color-mix(in srgb, var(--accent) 16%, var(--color-surface-2));
}

.agent-text {
  margin: 0;
  min-width: 0;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
  text-align: start;
  overflow-wrap: break-word;
  word-break: normal;
  white-space: pre-wrap;
}

.agent-typing {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--space-5);
}

.agent-typing i {
  display: block;
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-text-primary);
  animation: agent-typing 1.1s ease-in-out infinite;

  &:nth-child(2) {
    animation-delay: 0.16s;
  }

  &:nth-child(3) {
    animation-delay: 0.32s;
  }
}

@keyframes agent-typing {
  0%,
  80%,
  100% {
    opacity: 0.28;
    transform: translateY(0);
  }

  40% {
    opacity: 1;
    transform: translateY(calc(-1 * var(--space-1)));
  }
}

.agent-links {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-2);
  min-width: 0;
  margin-top: var(--space-3);
}

.agent-link {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  @include nest-item;
  color: var(--color-text-primary);

  &:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
}

.agent-link-kind {
  color: var(--color-text-muted);
  flex: 0 0 auto;
}

.agent-link-name {
  flex: 1;
  min-width: 0;
  @include text-ellipsis;
}

.agent-bubble.is-waiting {
  width: fit-content;
}

.agent-composer {
  @include island-shell;
  @include neon-wait-edge;
  align-items: flex-end;
  gap: var(--island-gap);
  height: auto;
  margin: var(--space-3) var(--space-4);
  width: auto;

  :deep(.app-button) {
    @include island-control;
    flex-shrink: 0;
  }
}

.agent-input {
  @include island-field;
  flex: 1;
  height: var(--island-item);
  min-height: var(--island-item);
  max-height: calc(2 * var(--space-16));
  overflow-x: hidden;
  overflow-y: auto;
  resize: none;
  // Высота ставится из JS на каждый input — без перехода текст «прыгает».
  transition: height var(--duration-fast) var(--ease-standard);

  @include mobile {
    font-size: 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-typing i {
    animation: none;
    opacity: 0.7;
  }

  .agent-shell,
  .agent-resize,
  .agent-resize__bar,
  .agent-chip,
  .agent-widget-enter-active,
  .agent-widget-leave-active,
  .sheet-backdrop-enter-active,
  .sheet-backdrop-leave-active {
    animation: none;
    transition: none;
  }

  // Композер растёт из JS на каждый input: без перехода высота меняется рывком,
  // с ним — текст «уплывает» под курсор. При уменьшенном движении — мгновенно.
  .agent-input {
    transition: none;
  }
}

.agent-widget-enter-active,
.agent-widget-leave-active,
.sheet-backdrop-enter-active,
.sheet-backdrop-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}

// Панель приезжает снизу — от пилюли в тулбаре, а не сверху экрана.
.agent-widget-enter-from,
.agent-widget-leave-to {
  opacity: 0;
  transform: translateY(var(--space-4));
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

  .agent-shell {
    inset-block-start: auto;
    inset-block-end: 0;
    inset-inline: 0;
    z-index: var(--z-modal);
    inline-size: 100%;
    max-inline-size: none;
    block-size: min(92dvh, 760px);
    border-bottom: none;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background-color: var(--color-bg, #121212);
  }

  .agent-head {
    grid-template-columns: minmax(0, 1fr) auto;
    padding-block-start: var(--space-2);
  }

  .agent-mark {
    grid-row: 2;
  }

  .agent-handle {
    display: block;
    grid-column: 1 / -1;
  }

  .agent-widget-enter-from,
  .agent-widget-leave-to {
    transform: translateY(100%);
  }

  .agent-thread {
    padding: var(--space-3) var(--space-4);
    gap: var(--space-3);
  }

  .agent-bubble {
    max-width: 92%;
  }

  .agent-chip,
  .agent-link {
    min-height: var(--space-9);
    padding: var(--space-2) var(--space-3);
  }

  .agent-input {
    min-height: var(--island-item);
  }

  .agent-composer {
    margin: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
  }
}
</style>
