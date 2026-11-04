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
        :class="{ 'is-anchored': isAnchored, 'is-resizing': isResizing, 'is-busy': typing || pending }"
        :style="shellStyle"
        role="dialog"
        aria-modal="true"
        aria-label="Агент"
        @submit.prevent="submit"
        @click.stop
        @keydown="handleShellKeydown"
      >
        <span class="agent-sheen" aria-hidden="true" />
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
            <p class="panel-head-note"><span class="panel-head-dot" aria-hidden="true" />{{ statusNote }}</p>
          </div>
          <div class="agent-head-actions">
            <AppButton
              type="button"
              variant="ghost"
              icon-only
              aria-label="Начать новый чат"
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
      <div class="agent-status" role="group" aria-label="Текущая доска">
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
      <!-- Переключатель чатов: без aria-controls и стрелочной навигации полный
      tablist был бы ловушкой, поэтому честная группа с aria-current. -->
      <div v-if="chats.length > 1 || memory.length" class="agent-chats" role="group" aria-label="Список чатов">
        <button
          v-for="chat in chats"
          :key="chat.id"
          type="button"
          class="agent-chat-tab"
          :aria-current="chat.id === activeChatId ? 'true' : undefined"
          :class="{ active: chat.id === activeChatId }"
          :disabled="pending || typing"
          @click="onSelectChat(chat.id)"
        >
          <span class="agent-chat-tab__title">{{ chat.title }}</span>
        </button>
      </div>

      <div ref="threadRef" class="agent-thread" role="log" aria-live="polite" aria-relevant="additions">
        <!-- Компактная шапка треда вместо большого героя: заголовок и одна строка. -->
        <div v-if="showEmpty" class="agent-empty">
          <div class="agent-empty__head">
            <h4>Опиши цель — соберу доску</h4>
            <p>Ветки, этапы, задачи, привычки — на доске, ссылки на них — в переписке</p>
          </div>
        </div>

        <div
          v-for="row in visibleThread"
          :key="row.id"
          class="agent-row"
          :class="row.role"
        >
          <div class="agent-bubble" :class="{ failed: row.failed }" :aria-busy="isStreaming(row.id) ? true : undefined">
            <p v-if="visibleText(row)" class="agent-text">{{ visibleText(row) }}</p>

            <!-- Уточняющий вопрос: текст вопроса + 1–3 настоящие кнопки-варианта.
            Выбор отправляется сразу, без подтверждения. -->
            <template v-if="!isStreaming(row.id)">
              <template v-if="row.question">
                <p :id="`agent-question-${row.id}`" class="agent-question">Уточню: {{ row.question }}</p>
                <div class="agent-options" role="group" :aria-labelledby="`agent-question-${row.id}`">
                  <button
                    v-for="option in row.options"
                    :key="option"
                    type="button"
                    class="agent-option"
                    :disabled="pending || typing"
                    @click="askOption(option)"
                  >
                    {{ option }}
                  </button>
                </div>
              </template>

              <!-- Строка-результат после применения правок: сводная линия
              «Готово: N объектов …», цифры — dot-matrix, сверх неё ничего. -->
              <div v-else-if="row.result" class="agent-result">
                <p v-if="!row.result.edited" class="agent-result__none">Доску не менял — только ответ</p>
                <template v-else>
                  <p class="agent-result__line">
                    <span class="agent-result__lead">Готово:</span>
                    <span v-for="(part, index) in row.result.parts" :key="part.key" class="agent-result__part">
                      <AppDotNumber
                        class="agent-result__digits"
                        :value="String(part.count)"
                        :label="`${part.count} ${part.word}`"
                      />
                      <span class="agent-result__unit">{{ part.word }}</span>
                      <span v-if="index < row.result.parts.length - 1" class="agent-result__sep" aria-hidden="true">,</span>
                    </span>
                    <span v-if="!row.result.parts.length" class="agent-result__unit">изменения применены</span>
                  </p>
                  <p class="agent-result__meta">{{ row.result.withLinks ? '— на доске, ссылки ниже' : '— на доске' }}</p>
                </template>
              </div>

              <div v-if="row.links?.length" class="agent-links">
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
            </template>
          </div>
        </div>

        <div v-if="liveRequest" class="agent-row user">
          <div class="agent-bubble">
            <p class="agent-text">{{ liveRequest }}</p>
          </div>
        </div>

        <div v-if="typing" class="agent-row assistant">
          <div class="agent-bubble is-waiting" role="status" aria-busy="true">
            <span class="agent-waiting">
              <span class="agent-typing" aria-hidden="true">
                <i></i>
                <i></i>
                <i></i>
              </span>
              <span class="agent-waiting__note">{{ waitingNote }}</span>
            </span>
          </div>
        </div>

        <div v-if="liveError && !typing" class="agent-row assistant">
          <div class="agent-bubble failed">
            <p class="agent-text">{{ liveError }}</p>
            <div v-if="lastFailed" class="agent-error-actions">
              <AppButton type="button" variant="secondary" size="sm" @click="retry">Ещё раз</AppButton>
            </div>
          </div>
        </div>

        <!-- Инициативы: карточки-строки в треде, без модалки и без тоста.
        Обычный контент внутри role="log" — новой live-зоны не появляется. -->
        <div v-if="showInitiatives" class="agent-initiatives" role="group" aria-label="Инициативы агента">
          <div v-for="item in initiatives" :key="item.id" class="agent-initiative">
            <p class="agent-initiative__line">{{ item.line }}</p>
            <p class="agent-initiative__meta">{{ item.meta }}</p>
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              :disabled="pending || typing"
              @click="submitHint(item.ask)"
            >
              {{ item.action }}
            </AppButton>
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

        <div class="agent-composer" :class="{ 'is-waiting': typing || pending }">
          <textarea
            ref="composerRef"
            v-model="request"
            class="agent-input"
            rows="1"
            maxlength="2000"
            :placeholder="composerPlaceholder"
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
import { ArrowUp, Check, GitBranch, Plus, Sparkles, X } from 'lucide-vue-next'
import type { AiEntityRef, AiMemoryEntry } from '~/types/ai.types'
import type { Task } from '~/types/task.types'
import { useAiAgent } from '~/composables/useAiAgent'
import { linksFromQuotedTitles, stripPublicFallbackNotice } from '~/utils/ai/chat'
import { getLocalDateKey } from '~/utils/analyticsMath'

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
// Текст неудавшейся отправки — кнопка «Ещё раз» повторяет именно его.
const lastFailed = ref('')
let streamTimer: number | null = null
let typingTimer: number | null = null
let typingUntil = 0
let queuedStream: { id: string; text: string } | null = null

const TYPING_MIN_MS = 700

// Быстрые действия: три утверждённых чипа. В режиме чтения чип про привычку
// убран — он обещает правку, которую панель не применит.
const suggestions = computed(() =>
  boardWritable.value
    ? ['Что сделать сегодня?', 'Привычка читать 20 минут', 'Что на доске?']
    : ['Что сделать сегодня?', 'Что на доске?']
)

// Имена состояний — одни и те же в строке статуса и в пилюле ожидания.
const STATUS_THINKING = 'Думает'
const STATUS_APPLYING = 'Правит доску'

const statusNote = computed(() => {
  if (status.value === 'applying') return STATUS_APPLYING
  if (status.value === 'thinking' || typing.value) return STATUS_THINKING
  if (!boardWritable.value) return 'Доска на чтение'
  return 'Готов'
})

const waitingNote = computed(() => (status.value === 'applying' ? STATUS_APPLYING : STATUS_THINKING))

const composerPlaceholder = computed(() =>
  boardWritable.value ? 'Цель или вопрос…' : 'Только спросить…'
)

type ChatRow = {
  id: string
  role: 'user' | 'assistant'
  text: string
  links?: AiEntityRef[]
  failed?: boolean
  result?: { edited: boolean; parts: Array<{ key: string; count: number; word: string }>; withLinks: boolean } | null
  question?: string
  options?: string[]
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

function pluralRu(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

const KIND_ORDER = ['branch', 'milestone', 'task', 'tag', 'reward'] as const
const KIND_WORDS: Record<string, [string, string, string]> = {
  branch: ['ветка', 'ветки', 'веток'],
  milestone: ['этап', 'этапа', 'этапов'],
  task: ['задача', 'задачи', 'задач'],
  tag: ['тег', 'тега', 'тегов'],
  reward: ['награда', 'награды', 'наград'],
}

// Сводная строка результата считается по реальным ссылкам строки; если ссылок
// нет, но правки применялись — честный fallback без выдуманных чисел.
function resultOf(entry: AiMemoryEntry, links: AiEntityRef[]) {
  if (!entry.applied?.length) {
    return { edited: false, parts: [] as Array<{ key: string; count: number; word: string }>, withLinks: links.length > 0 }
  }
  const counts = new Map<string, number>()
  for (const link of links) counts.set(link.kind, (counts.get(link.kind) || 0) + 1)
  const parts: Array<{ key: string; count: number; word: string }> = []
  for (const kind of KIND_ORDER) {
    const count = counts.get(kind)
    const forms = KIND_WORDS[kind]
    if (!count || !forms) continue
    parts.push({ key: kind, count, word: pluralRu(count, forms[0], forms[1], forms[2]) })
  }
  return { edited: true, parts, withLinks: links.length > 0 }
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

// ── Инициативы ───────────────────────────────────────────────────────────────
// Все числа берутся из реального стора, выдуманных нет ни в одной строке.
const DAY_MS = 86_400_000

function daysSince(ts?: number) {
  if (!ts) return 0
  return Math.max(0, Math.floor((Date.now() - ts) / DAY_MS))
}

type Initiative = { id: string; line: string; meta: string; action: string; ask: string }

const initiatives = computed<Initiative[]>(() => {
  const list: Initiative[] = []
  const now = new Date()
  const todayKey = getLocalDateKey(now)
  const tomorrowKey = getLocalDateKey(new Date(now.getTime() + DAY_MS))
  const tasks = tasksStore.tasks
  const taskById = new Map<string, Task>(tasks.map((task) => [task.id, task]))

  // 1. Завтра дедлайн этапа: незакрытые задачи этапа с датой на завтра.
  const due = (() => {
    for (const branch of branchesStore.branches) {
      for (const milestone of branch.milestones || []) {
        if (milestone.status === 'completed' || milestone.achieved) continue
        const count = (milestone.taskIds || []).filter((id) => {
          const task = taskById.get(id)
          return task ? !task.done && task.targetDate === tomorrowKey : false
        }).length
        if (count) return { milestone, count }
      }
    }
    return null
  })()
  if (due) {
    list.push({
      id: `due-${due.milestone.id}`,
      line: `Завтра дедлайн этапа ${due.milestone.name}. Осталось ${pluralRu(due.count, 'задача', 'задачи', 'задач')}.`,
      meta: 'задачи этапа с датой на завтра',
      action: 'Разобрать, что успеть',
      ask: `Разбери этап «${due.milestone.name}»: что успеть к завтрашнему дню?`,
    })
  }

  // 2. Привычка срывается: дни без отметки от последней отметки (или создания).
  const lapsed = (() => {
    for (const task of tasks) {
      if (task.type !== 'HABIT') continue
      const days = daysSince(task.lastCompletedAt ?? task.createdAt)
      if (days >= 2) return { title: task.title, days }
    }
    return null
  })()
  if (lapsed) {
    list.push({
      id: `lapsed-${lapsed.title}`,
      line: `${lapsed.title} срывается ${lapsed.days} ${pluralRu(lapsed.days, 'день', 'дня', 'дней')} подряд.`,
      meta: 'считаем от последней отметки привычки',
      action: 'Сделать проще',
      ask: `Сделай проще привычку «${lapsed.title}»`,
    })
  }

  // 3. Свободные слоты: слот = час с 9 до 22 без задачи на сегодня; модель
  // открыто написана в мета-строке карточки.
  const busyHours = new Set<number>()
  for (const task of tasks) {
    if (task.done || task.targetDate !== todayKey || !task.targetTime) continue
    const hour = Number.parseInt(task.targetTime.slice(0, 2), 10)
    if (Number.isFinite(hour)) busyHours.add(hour)
  }
  let free = 0
  for (let hour = Math.max(now.getHours(), 9); hour <= 22; hour += 1) {
    if (!busyHours.has(hour)) free += 1
  }
  const unscheduled = tasks.filter((task) => !task.done && !task.targetDate && task.type !== 'HABIT').length
  if (free >= 3 && unscheduled > 0) {
    list.push({
      id: 'free-slots',
      line: `Сегодня ${free} ${pluralRu(free, 'свободный слот', 'свободных слота', 'свободных слотов')}.`,
      meta: 'слот — час с 9 до 22 без задачи',
      action: 'Подобрать задачи',
      ask: 'Подбери задачи на сегодняшние свободные слоты',
    })
  }

  // 4. Этап стоит без движения: последний след задач этапа старше недели.
  const stalled = (() => {
    for (const branch of branchesStore.branches) {
      for (const milestone of branch.milestones || []) {
        if (milestone.status === 'completed' || milestone.achieved) continue
        const items = (milestone.taskIds || [])
          .map((id) => taskById.get(id))
          .filter((task): task is Task => task !== undefined)
        if (!items.length) continue
        const lastTouch = items.reduce(
          (acc, task) => Math.max(acc, task.updatedAt ?? task.completedAt ?? task.createdAt ?? 0),
          0
        )
        const days = daysSince(lastTouch)
        if (lastTouch && days >= 7) return { milestone, days }
      }
    }
    return null
  })()
  if (stalled) {
    list.push({
      id: `stalled-${stalled.milestone.id}`,
      line: `Этап ${stalled.milestone.name} стоит без движения ${stalled.days} ${pluralRu(stalled.days, 'день', 'дня', 'дней')}.`,
      meta: 'считаем по последнему изменению задач этапа',
      action: 'Разбить на шаги',
      ask: `Разбей этап «${stalled.milestone.name}» на шаги`,
    })
  }

  // 5. Пустой день: ни одной незакрытой задачи с датой на сегодня.
  const todayCount = tasks.filter((task) => !task.done && task.targetDate === todayKey).length
  if (!todayCount) {
    list.push({
      id: 'empty-day',
      line: 'На сегодня задач нет ни одной.',
      meta: 'нет незакрытых задач с датой на сегодня',
      action: 'Собрать план на день',
      ask: 'Собери план на сегодня',
    })
  }

  return list.slice(0, 3)
})

// Инициативы не перекрывают живой диалог: прячутся, пока есть отправка,
// ответ в полёте или ошибка.
const showInitiatives = computed(
  () =>
    initiatives.value.length > 0 &&
    !pending.value &&
    !typing.value &&
    !liveRequest.value &&
    !liveError.value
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
  // Пока в треде нет сообщений, а есть только вводная карточка и инициативы,
  // прокрутка к низу съедала бы заголовок: держим ленту сверху.
  const hasMessages = visibleThread.value.length > 0 || Boolean(liveRequest.value) || typing.value || Boolean(liveError.value)
  root.scrollTop = hasMessages ? root.scrollHeight : 0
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
  lastFailed.value = ''
  nextTick(resizeComposer)
  shouldStream.value = true
  const ok = await ask(text)
  if (!ok && !request.value.trim()) {
    request.value = text
    lastFailed.value = text
    nextTick(resizeComposer)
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

// ── Фокус: ловушка внутри диалога и возврат триггеру ────────────────────────
// При открытии фокус уходит в композер, Tab ходит по панели, Escape/закрытие
// возвращают фокус кнопке-пилюле (или кнопке шапки), а не body.
let openerElement: HTMLElement | null = null

function rememberOpener() {
  if (!import.meta.client) return
  const active = document.activeElement
  openerElement = active instanceof HTMLElement && active !== document.body ? active : null
}

function restoreOpenerFocus() {
  if (!import.meta.client) return
  const target =
    openerElement && openerElement.isConnected
      ? openerElement
      : document.querySelector<HTMLElement>(AGENT_PILL_SELECTOR) ??
        document.querySelector<HTMLElement>('.header-agent-button')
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
  rememberOpener()
  startAnchorTracking()
  nextTick(() => {
    resizeComposer()
    scrollThread()
    composerRef.value?.focus()
  })
})

onActivated(() => {
  isSurfaceActive.value = true
  rememberOpener()
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  syncBodyLock(true)
  startAnchorTracking()
  nextTick(() => {
    resizeComposer()
    scrollThread()
    composerRef.value?.focus()
  })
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
// Панель агента: стекло с глубиной, акцентные карточки и крупная иерархия.
// Только токены проекта: цвета, отступы, радиусы, тени. Свечение собирается
// из --accent-rgb, который выставляет стор настроек, поэтому панель меняет
// оттенок вместе с акцентом пользователя, без новых hex.

.agent-shell {
  // Лимиты ресайза читает скрипт через getComputedStyle — числа живут здесь.
  --agent-min-w: 320px;
  --agent-min-h: 360px;
  --agent-max-w: 560px;
  --agent-glow: rgba(var(--accent-rgb, 255, 255, 255), 0.2);
  --agent-glow-soft: rgba(var(--accent-rgb, 255, 255, 255), 0.07);
  --agent-line: color-mix(in srgb, var(--color-text-primary) 8%, transparent);

  // Усиленный блюр: панель висит над доской, фон должен уходить в глубину.
  --glass-filter: blur(28px) saturate(1.4);

  @include glass;

  position: fixed;
  inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
  inset-block-end: auto;
  inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
  z-index: var(--z-dropdown);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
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

// Свечение сверху: верхний левый угол теплее, нижний остаётся тёмным.
.agent-sheen {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  background:
    radial-gradient(120% 80% at 12% 0%, var(--agent-glow), transparent 62%),
    radial-gradient(90% 60% at 100% 100%, var(--agent-glow-soft), transparent 70%);
  opacity: 1;
  pointer-events: none;
}

// Тонкая световая кромка поверх стекла: без неё панель сливается с доской.
.agent-shell::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  border: 1px solid var(--agent-line);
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

// Шапка: иконка в акцентной плашке, крупный заголовок, статус строкой ниже.
.agent-head {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4) var(--space-2);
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

.agent-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background:
    linear-gradient(150deg, var(--agent-glow), transparent 70%),
    var(--color-surface-2);
  color: var(--color-accent);
  box-shadow: inset 0 1px 0 var(--agent-line);
}

.panel-head-text {
  display: grid;
  gap: 1px;
  min-width: 0;

  h3 {
    @include text-ellipsis;

    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    letter-spacing: -0.01em;
    line-height: var(--leading-tight);
  }
}

.panel-head-note {
  @include text-ellipsis;

  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

// Точка статуса: живая, пока агент работает, иначе спокойная.
.panel-head-dot {
  width: var(--space-1);
  height: var(--space-1);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  box-shadow: 0 0 0 3px var(--agent-glow-soft);
  transition: background-color var(--transition-standard);
}

.agent-shell.is-busy .panel-head-dot {
  animation: agent-pulse 1.4s var(--ease-standard) infinite;
}

.agent-head-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
}

// Список чатов: горизонтальная лента пилюль.
.agent-chats {
  position: relative;
  z-index: 1;
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--space-4) var(--space-2);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.agent-chat-tab {
  flex: 0 0 auto;
  max-width: 11rem;
  min-width: 0;
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-2) 55%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
    color: var(--color-text-primary);
  }

  &.active {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    background: color-mix(in srgb, var(--color-accent) 14%, var(--color-surface-2));
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.agent-chat-tab__title {
  @include text-ellipsis;

  display: block;
}

.sheet-backdrop {
  display: none;
}

// Основной блок: статус доски сверху, лента, подсказки, композер снизу.
.agent-panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.agent-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  margin: 0 var(--space-4) var(--space-2);
  @include nest-shell(var(--radius-full), var(--space-1));

  padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--board-toolbar-surface);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

.agent-status__mark {
  width: var(--space-2);
  height: var(--space-2);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--board-mark, var(--color-accent));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--board-mark, var(--color-accent)) 22%, transparent);
}

.agent-status__board {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  color: var(--color-text-secondary);

  span {
    @include text-ellipsis;
  }
}

.agent-status__mode {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
  margin-inline-start: auto;
  padding: 1px var(--space-2);
  border: 1px solid color-mix(in srgb, var(--color-accent) 34%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-text-primary);

  &.is-readonly {
    border-color: var(--ui-border-color);
    background: transparent;
    color: var(--color-text-secondary);
  }
}

// Лента: прокрутка с растворяющимися краями, чтобы карточки уходили в глубину.
.agent-thread {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-3);

  // Карточки не сжимаются, когда лента переполнена: иначе flex урезает
  // вводную карточку до полоски вместо прокрутки.
  > * {
    flex: 0 0 auto;
  }
  min-height: 0;
  padding: var(--space-1) var(--space-4) var(--space-3);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  mask-image: linear-gradient(to bottom, transparent, black var(--space-2), black calc(100% - var(--space-6)), transparent);
}

.agent-empty {
  position: relative;
  padding: var(--space-5);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(120% 100% at 0% 0%, var(--agent-glow), transparent 70%),
    color-mix(in srgb, var(--color-surface-2) 45%, transparent);
}

.agent-empty__head {
  display: grid;
  gap: var(--space-1);

  h4 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    letter-spacing: -0.02em;
    line-height: var(--leading-tight);
  }

  p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-relaxed);
  }
}

.agent-row {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;

  &.user {
    align-items: flex-end;
  }
}

.agent-bubble {
  position: relative;
  max-width: 100%;
  min-width: 0;
  padding: var(--space-3) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 48%, transparent);
  box-shadow: inset 0 1px 0 var(--agent-line);

  &.failed {
    border-color: color-mix(in srgb, var(--color-error) 40%, transparent);
    background: color-mix(in srgb, var(--color-error) 10%, var(--color-surface-2));
  }
}

.agent-row.user .agent-bubble {
  border-color: color-mix(in srgb, var(--color-accent) 26%, transparent);
  border-end-end-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-2));
}

.agent-text {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  overflow-wrap: anywhere;

  & + .agent-text {
    margin-top: var(--space-2);
  }
}

// Уточняющий вопрос и варианты ответа.
.agent-question {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.agent-options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-2);
}

.agent-option {
  @include nest-item;

  padding: var(--space-1) var(--space-3);
  border: 1px solid color-mix(in srgb, var(--color-accent) 34%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

// Итог правок: точка-матрица крупно, подпись мелко.
.agent-result {
  display: grid;
  gap: 1px;
  margin-top: var(--space-2);
}

.agent-result__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.agent-result__lead {
  color: var(--color-text-secondary);
}

.agent-result__part {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.agent-result__digits {
  --dot-lit: var(--color-accent);
  --dot-dim: color-mix(in srgb, var(--color-text-primary) 18%, transparent);
}

.agent-result__unit {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.agent-result__sep {
  color: var(--color-text-muted);
}

.agent-result__meta,
.agent-result__none {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
}

// Ссылки на объекты доски: компактные чипы.
.agent-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-2);
}

.agent-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  max-width: 100%;
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-3) 55%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-2xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background-color var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }
}

.agent-link-kind {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.agent-link-name {
  @include text-ellipsis;
}

// Ожидание: три точки в акценте.
.agent-bubble.is-waiting {
  background: color-mix(in srgb, var(--color-surface-2) 36%, transparent);
}

.agent-waiting {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.agent-typing {
  display: inline-flex;
  gap: var(--space-1);

  i {
    width: var(--space-1);
    height: var(--space-1);
    border-radius: var(--radius-full);
    background: var(--color-accent);
    animation: agent-typing 1.1s var(--ease-standard) infinite;

    &:nth-child(2) {
      animation-delay: 0.15s;
    }

    &:nth-child(3) {
      animation-delay: 0.3s;
    }
  }
}

.agent-error-actions {
  display: flex;
  margin-top: var(--space-2);
}

// Инициативы: карточки с акцентной кромкой слева.
.agent-initiatives {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin-top: var(--space-1);
}

.agent-initiative {
  position: relative;
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-3) 42%, transparent);
  transition:
    border-color var(--transition-standard),
    background-color var(--transition-standard);

  &::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    width: 2px;
    background: color-mix(in srgb, var(--color-accent) 70%, transparent);
  }

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
  }

  &__line {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    line-height: var(--leading-tight);
  }

  &__meta {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    line-height: var(--leading-relaxed);
  }

  // Действие не растягивается на всю карточку: это ссылка, а не баннер.
  > button {
    justify-self: start;
    inline-size: auto;
    margin-top: var(--space-1);
  }
}

// Подсказки: одна лента, без переноса на две строки.
.agent-actions {
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--space-4) var(--space-2);
  flex-wrap: wrap;
}

.agent-chip {
  flex: 0 0 auto;
  max-width: 15rem;
  padding: var(--space-1) var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-2) 40%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
  min-height: var(--control-height-sm);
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

// Композер: поле и круглая кнопка отправки.
.agent-composer {
  // Композер — остров: форма и стекло приходят из миксинов, поверх них только
  // геометрия под ширину панели и неоновая кромка ожидания.
  @include island-shell;
  @include neon-wait-edge;

  --neon-edge: var(--color-accent);

  align-items: flex-end;
  width: auto;
  height: auto;
  min-height: 0;
  flex: 0 0 auto;
  gap: var(--space-2);
  margin: 0 var(--space-4) var(--space-3);
  padding: var(--space-1) var(--space-1) var(--space-1) var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 62%, transparent);
  box-shadow: inset 0 1px 0 var(--agent-line);
  transition:
    border-color var(--transition-standard),
    box-shadow var(--transition-standard);

  &:focus-within {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    box-shadow:
      inset 0 1px 0 var(--agent-line),
      0 0 0 3px var(--agent-glow-soft);
  }

  &.is-waiting {
    opacity: 0.9;
  }
}

.agent-input {
  flex: 1;
  min-width: 0;
  max-height: 8rem;
  padding: var(--space-2) 0;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  resize: none;
  transition: height var(--duration-fast) var(--ease-standard);

  &::placeholder {
    color: var(--color-text-muted);
  }

  &:focus {
    outline: none;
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
  }

  .agent-composer {
    margin-block-end: max(var(--space-3), env(safe-area-inset-bottom, 0px));
  }

  // На пальце чип обязан быть не ниже 44 px: это контрол, а не подпись.
  .agent-chip {
    min-height: var(--touch-target);
  }
}

@keyframes agent-typing {
  0%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }

  50% {
    opacity: 1;
    transform: translateY(-1px);
  }
}

@keyframes agent-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px var(--agent-glow-soft);
  }

  50% {
    box-shadow: 0 0 0 5px var(--agent-glow);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-shell,
  .agent-chip,
  .agent-option,
  .agent-link,
  .agent-chat-tab,
  .agent-composer {
    transition: none;
  }

  .panel-head-dot,
  .agent-typing i {
    animation: none;
  }

  .agent-input {
    transition: none;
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
</style>
