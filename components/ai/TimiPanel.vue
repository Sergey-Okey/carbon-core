<template>
  <Teleport to="body" :disabled="!isHeaderAnchored && !isMobile">
  <div
    ref="panelRoot"
    class="timi-panel"
    :class="{
      'is-menu-hidden': uiStore.mobileMenuHidden,
      'is-compact': isCompact,
      'is-empty': !messages.length,
      'is-mobile-workspace': mobileWorkspace,
      'is-thinking': status === 'typing',
      'is-docked': docked,
      'has-choices': !docked && !mobileWorkspace && hasChoices && panelMode === 'ask',
      'is-report': panelMode === 'report',
      'is-header-anchored': isHeaderAnchored,
      'is-offscreen': !boardVisible,
      'is-keyboard-open': keyboardOpen,
      'is-keyboard-compact': keyboardOpen && visualHeight < 320,
      'is-motion-enabled': settings.animationsEnabled,
    }"
    :style="{ '--timi-keyboard-inset': `${keyboardInset}px`, '--timi-visual-height': visualHeight ? `${visualHeight}px` : undefined }"
    @transitionrun.self="followPanelTransition"
    @transitionend.self="measurePanel"
    @transitioncancel.self="measurePanel"
    @touchstart.passive="onTouchStart"
    @touchend="onTouchEnd"
  >
    <span v-if="mobileWorkspace" class="timi-panel__lens" aria-hidden="true" />
    <button
      v-if="mobileWorkspace && !keyboardOpen && panelMode === 'ask'"
      type="button"
      class="timi-panel__handle"
      :aria-label="uiStore.mobileMenuHidden ? 'Показать нижнюю навигацию' : 'Скрыть нижнюю навигацию'"
      :aria-pressed="uiStore.mobileMenuHidden"
      @click.stop="toggleWorkspaceNavigation"
    >
      <span aria-hidden="true" />
    </button>
    <Transition v-if="panelMode === 'ask'" name="timi-choice" mode="out-in">
      <TimiChoices
        v-if="hasChoices && !mobileWorkspace && !docked"
        key="choices"
        flat
        :question="pendingQuestion"
        :options="pendingOptions"
        :disabled="demoExhausted || status === 'typing'"
        @choose="choose"
      />

      <div v-else-if="!docked || pendingCard || showQuota" key="top" class="timi-panel__top">
        <button v-if="mobileWorkspace" ref="addAttachmentEl" type="button" class="timi-panel__round"
          :aria-label="tray ? 'Закрыть меню' : 'Добавить вложение'"
          :aria-expanded="tray" :disabled="!!editing || demoExhausted || voicePending"
          @click.stop="toggleTray">
          <X v-if="tray" :size="21" aria-hidden="true" />
          <Plus v-else :size="23" aria-hidden="true" />
        </button>
        <div
          class="timi-panel__status"
          :class="{ 'is-error': status === 'error' }"
          :aria-live="demoExhausted ? 'off' : 'polite'"
        >
          <span
            v-if="!mobileWorkspace && !topic && !pendingCard && !showQuota"
            class="timi-panel__trail"
            :class="{ 'is-typing': status === 'typing' }"
            aria-hidden="true"
          >
            <i /><i /><i />
            <span class="timi-panel__runner" />
          </span>
          <button
            v-if="pendingCard && !demoExhausted"
            type="button"
            class="timi-panel__word timi-panel__context"
            :aria-label="pendingCard.kind === 'task' ? 'Убрать задачу из вопроса' : pendingCard.kind === 'branch' ? 'Убрать ветку из вопроса' : 'Убрать этап из вопроса'"
            :title="cardLabel"
            @click.stop="detachCard"
          >
            <span class="timi-panel__word-text">{{ cardLabel }}</span>
            <X :size="16" aria-hidden="true" />
          </button>
          <span v-else-if="showQuota && countdown" class="timi-panel__quota" role="timer" aria-live="off">
            Новые запросы через <span class="timi-panel__countdown">{{ countdown }}</span>
          </span>
          <span v-else-if="showQuota" class="timi-panel__quota" role="status">
            <template v-if="demoExhausted">{{ resetAt ? 'Проверяю лимит…' : 'Бесплатные запросы закончились' }}</template>
            <template v-else>Осталось {{ demoRemaining }} из 3 запросов</template>
          </span>
          <span v-else-if="!mobileWorkspace" class="timi-panel__word" role="status">
            <AlertCircle v-if="status === 'error'" :size="16" class="timi-panel__icon timi-panel__icon--error" aria-hidden="true" />
            <span class="timi-panel__word-text">{{ topic }}</span>
          </span>
        </div>

        <button
          v-if="!docked"
          ref="clearChatEl"
          type="button"
          class="timi-panel__round"
          aria-label="Очистить чат"
          @click.stop="handleClear"
          :disabled="isClearDisabled"
          :aria-disabled="isClearDisabled"
        >
          <Eraser :size="mobileWorkspace ? 19 : 18" class="timi-panel__icon" aria-hidden="true" />
        </button>
      </div>
    </Transition>

    <template v-if="mobileWorkspace && panelMode === 'ask'">
      <div v-if="editing" class="timi-panel__editing">
        Редактирование сообщения
        <button type="button" class="timi-panel__round" aria-label="Отменить редактирование" @click="cancelEdit">
          <X :size="17" aria-hidden="true" />
        </button>
      </div>
      <template v-else>
        <button v-if="response && hasDetails && !tray" class="timi-panel__round timi-panel__fold" type="button"
          :aria-label="collapsed ? 'Показать карточки' : 'Свернуть карточки'"
          :aria-expanded="!collapsed" @click="foldedReply = collapsed ? null : response">
          <ChevronUp v-if="collapsed" :size="17" aria-hidden="true" />
          <ChevronDown v-else :size="17" aria-hidden="true" />
        </button>
        <div class="timi-panel__drawer" :class="{ 'is-expanded': showContent }" :inert="!showContent">
          <div class="timi-panel__scroll">
            <div class="timi-panel__content">
              <TimiAttachments v-if="tray" v-model="attachment" v-model:open="tray"
                v-model:error="fileError" v-model:loading="loadingFile" :photos="allowMedia && !pendingCard"
                :photo-reason="photoReason"
                @dismiss="closeAttachmentTray" />
              <span v-if="fileError" role="alert" class="timi-panel__file-error">{{ fileError }}</span>
              <template v-if="!tray && response && (!collapsed || !attachment && !fileError)">
                <TimiLiveWidgets v-if="response.liveWidget" :key="response.id" :kind="response.liveWidget"
                  @close="foldedReply = response" />
                <TimiChoices v-if="hasChoices" mobile flat :question="response.question ?? ''" :options="pendingOptions"
                  :disabled="demoExhausted || voicePending || status === 'typing'" @choose="choose" />
              </template>
            </div>
          </div>
        </div>
        <TimiAttachments v-if="attachment" preview-only v-model="attachment" v-model:open="tray"
          v-model:error="fileError" v-model:loading="loadingFile" :photos="allowMedia && !pendingCard" />
        <span v-if="voiceError" role="status" class="timi-panel__feedback">{{ voiceError }}</span>
      </template>
    </template>

    <Transition name="timi-applied">
      <div
        v-if="panelMode === 'ask' && appliedActions.length && (!mobileWorkspace || (!tray && !editing && !collapsed && status !== 'typing'))"
        class="timi-panel__applied"
        role="region" aria-label="Результат действий Тими" aria-live="polite"
      >
        <header class="timi-panel__applied-head">
          <strong>{{ appliedHeading }}</strong>
          <span v-if="appliedActions.length > 1">Всего: {{ appliedActions.length }}</span>
        </header>
        <div class="timi-panel__applied-list" role="list">
          <div
            v-for="item in visibleActions"
            :key="item.id"
            class="timi-panel__applied-item"
            :class="{ 'is-warn': item.kind === 'warn' }"
            role="listitem"
          >
            <span class="timi-panel__applied-icon" aria-hidden="true">
              <component :is="item.kind !== 'warn' && !appliedPresentation.serverVerified ? Clock3 : TIMI_ACTION_ICONS[item.kind]" :size="16" />
            </span>
            <span class="timi-panel__applied-text">{{ item.text }}</span>
            <button
              v-if="item.undoable"
              type="button"
              class="timi-panel__undo"
              :aria-label="`Отменить: ${item.text}`"
              @click.stop="undoAppliedAction(item.id)"
            >
              <Undo2 :size="14" class="timi-panel__undo-icon" aria-hidden="true" />
            </button>
          </div>
        </div>
        <button
          v-if="hiddenActionCount"
          ref="moreEl"
          type="button"
          class="timi-panel__applied-more"
          @click.stop="openReport"
        >
          <MoreHorizontal :size="14" aria-hidden="true" />
          Ещё {{ hiddenActionCount }}
        </button>
      </div>
    </Transition>

    <div v-if="demoExhausted && status !== 'typing' && panelMode === 'ask'" class="timi-panel__limit">
      <AppButton v-if="docked" variant="ghost" icon-only class="dock-action" type="button"
        aria-label="Свернуть Тими" title="Свернуть Тими" @click.stop="emit('closeDock')">
        <TimiAvatar :size="30" />
      </AppButton>
      <SubscriptionFog feature="timi" compact />
    </div>
    <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
    <div class="timi-panel__body" @click="focusField" v-else-if="panelMode === 'ask'">
      <AppButton v-if="docked" variant="ghost" icon-only class="dock-action" type="button"
        aria-label="Свернуть Тими" title="Свернуть Тими" @click.stop="emit('closeDock')">
        <TimiAvatar ref="composerOrb" :size="30" spin burst-on-mount :thinking="status === 'typing'" />
      </AppButton>
      <div class="timi-panel__composer-field">
        <textarea
          ref="fieldEl"
          v-model="inputText"
          class="timi-panel__input"
          :class="{ 'has-inline-notice': showDockNotice }"
          rows="1"
          :placeholder="mobileWorkspace ? mobilePlaceholder : showDockNotice ? '' : 'Спросите Тими…'"
          :aria-label="editing ? 'Редактировать сообщение' : mobileWorkspace ? 'Сообщение Тими' : 'Тими'"
          :maxlength="mobileWorkspace ? 2000 : undefined"
          :readonly="voicePending"
          @input="onInput"
          @focus="onFieldFocus"
          @blur="onFieldBlur"
          @keydown.enter.exact="handleComposerEnter"
        />
        <button v-if="mobileWorkspace && showMic && !fieldFocused" class="timi-panel__voice-hold" type="button" tabindex="-1" aria-hidden="true"
          @pointerdown="holdComposer" @pointermove="moveComposerHold" @pointerup="releaseComposerHold"
          @pointercancel="cancelComposerHold" @click.stop="tapComposer" @contextmenu.prevent />
        <span v-if="docked" class="timi-panel__inline-notice" :class="{ 'is-error': status === 'error' }"
          :role="showDockNotice ? 'status' : undefined" aria-live="polite">
          <component :is="progressIcon" v-if="showDockNotice && status === 'typing' && progressIcon" :size="16" aria-hidden="true" />
          <span>{{ showDockNotice ? dockNotice : '' }}</span>
        </span>
      </div>
      <button v-if="mobileWorkspace && showMic" type="button" class="timi-panel__send timi-panel__mic"
        :aria-label="micLabel" :aria-pressed="voiceMode === 'listening'"
        :aria-busy="voiceMode === 'thinking'" @pointerdown="startVoice" @pointermove="moveVoice"
        @pointerup="releaseVoice" @pointercancel="cancelVoice" @contextmenu.prevent
        @click.stop="activateVoice">
        <span v-if="voiceMode === 'listening'" class="timi-panel__stop" aria-hidden="true" />
        <Volume2 v-else-if="voiceMode === 'speaking'" :size="19" aria-hidden="true" />
        <Mic v-else :size="19" aria-hidden="true" />
      </button>
      <button v-else-if="mobileWorkspace" type="button" class="timi-panel__send"
        :aria-label="sendLabel" :disabled="mobileSendDisabled"
        @click.stop="status === 'typing' ? cancel() : submit()">
        <span v-if="status === 'typing'" class="timi-panel__stop" aria-hidden="true" />
        <Check v-else-if="editing" :size="19" aria-hidden="true" />
        <RotateCcw v-else-if="retry" :size="17" aria-hidden="true" />
        <ArrowUp v-else :size="19" aria-hidden="true" />
      </button>
      <template v-else>
      <AppButton
        v-if="status === 'typing'"
        type="button" variant="ghost" icon-only
        class="timi-panel__send timi-panel__send--cancel"
        aria-label="Отменить ответ"
        @click.stop="cancel"
      >
        <svg class="timi-panel__send-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2" y="3" width="12" height="10" rx="2" fill="currentColor" />
        </svg>
      </AppButton>
      <AppButton
        v-else
        type="button" variant="primary" icon-only
        class="timi-panel__send"
        aria-label="Отправить"
        :disabled="isSendDisabled"
        :aria-disabled="isSendDisabled"
        @click.stop="submit"
      >
        <ArrowUp :size="16" class="timi-panel__send-icon" aria-hidden="true" />
      </AppButton>
      </template>
    </div>

    <TimiReport
      v-if="panelMode === 'report'"
      :actions="appliedActions"
      :receipt-status="appliedReceiptStatus"
      @close="closeReport"
      @undo="undoAppliedAction"
    />
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useDocumentVisibility } from '@vueuse/core'
import Clock3 from 'lucide-vue-next/dist/esm/icons/clock-3.js'
import { timiActionPresentation } from '~/utils/timiActionStatus'
import AlertCircle from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import ArrowUp from 'lucide-vue-next/dist/esm/icons/arrow-up.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import ChevronUp from 'lucide-vue-next/dist/esm/icons/chevron-up.js'
import Eraser from 'lucide-vue-next/dist/esm/icons/eraser.js'
import Mic from 'lucide-vue-next/dist/esm/icons/mic.js'
import MoreHorizontal from 'lucide-vue-next/dist/esm/icons/ellipsis.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Undo2 from 'lucide-vue-next/dist/esm/icons/undo-2.js'
import Volume2 from 'lucide-vue-next/dist/esm/icons/volume-2.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { TIMI_ERROR_TOPIC } from '~/composables/useTimi'
import type { TimiActionReport, TimiMessage, TimiWidgetActionKind } from '~/composables/useTimi'
import { useTimiVoice } from '~/composables/useTimiVoice'
import { useTimiDemoQuota } from '~/composables/useTimiDemoQuota'
import { useAuthStore } from '~/stores/auth.store'
import TimiAttachments, { type ComposerAttachment } from './TimiAttachments.vue'
import TimiLiveWidgets from './TimiLiveWidgets.vue'

const {
  send, clear, messages, status, activeChatId, draft, pendingOptions, askOption, progressLabel, appliedActions,
  cancel, undoAppliedAction, dismissAppliedActions, pendingCard, cardOpener, analyzePhoto, editUserMessage, retryLast,
} = useTimi()
const { isDemo: isTimiDemo, limited: timiLimited, remaining: demoRemaining, exhausted: demoExhausted, resetAt, refresh: refreshQuota } = useTimiDemoQuota()
const showQuota = computed(() => timiLimited.value && demoRemaining.value !== null && status.value !== 'typing')
const countdown = ref('')
const visibility = useDocumentVisibility()
// Tick only while the locked panel is visible. The shared store alone refreshes access.
watch([demoExhausted, resetAt, visibility], ([locked, deadline, state], _, onCleanup) => {
  countdown.value = ''
  if (!locked || !deadline || state !== 'visible') return
  let timer: ReturnType<typeof setTimeout>
  function tick() {
    const ms = deadline - Date.now()
    if (ms <= 0) {
      countdown.value = ''
      return
    }
    const seconds = Math.ceil(ms / 1000)
    countdown.value = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(value => String(value).padStart(2, '0')).join(':')
    timer = setTimeout(tick, ms % 1000 || 1000)
  }
  tick()
  onCleanup(() => clearTimeout(timer))
}, { immediate: true })

const TIMI_ACTION_ICONS: Record<TimiActionReport['kind'], typeof Plus> = {
  add: Check,
  archive: Archive,
  remove: Trash2,
  complete: Check,
  update: Pencil,
  warn: AlertCircle,
}

const props = defineProps<{ docked?: boolean; dockNotice?: string; progressIcon?: import('vue').Component; mobileWorkspace?: boolean }>()
function toggleWorkspaceNavigation() {
  if (swipeMoved) {
    swipeMoved = false
    return
  }
  uiStore.setMobileMenuHidden(!uiStore.mobileMenuHidden)
}
type VoiceMode = 'idle' | 'listening' | 'thinking' | 'speaking'
const emit = defineEmits<{
  inset: [height: number]
  closeDock: []
  firstSend: []
  voiceMode: [mode: VoiceMode]
  speechBeat: [strength: number]
  widgetAction: [messageId: string, payload: { index: number; action: TimiWidgetActionKind }]
}>()
const settings = useSettingsStore()
const panelRoot = ref<HTMLElement | null>(null)
let panelObserver: ResizeObserver | undefined
let panelMeasureFrame = 0

// ResizeObserver reports size changes, not translations. Keep the feed inset
// synchronized during the navigation/composer position transition as well.
function followPanelTransition(event: TransitionEvent) {
  if (!props.mobileWorkspace || !/inset|bottom|padding|width|size/.test(event.propertyName)) return
  cancelAnimationFrame(panelMeasureFrame)
  const deadline = performance.now() + 700
  function frame() {
    measurePanel()
    if (performance.now() < deadline) panelMeasureFrame = requestAnimationFrame(frame)
  }
  panelMeasureFrame = requestAnimationFrame(frame)
}
function measurePanel() {
  const box = panelRoot.value?.getBoundingClientRect()
  if (box && isMobile.value && box.height) emit('inset', window.innerHeight - box.top)
}

function startQuestion(question: string) {
  if (!draft.value.trim()) draft.value = question
  nextTick(() => {
    resizeField()
    fieldEl.value?.focus()
  })
}
const panelMode = ref<'ask' | 'report'>('ask')
defineExpose({ startQuestion, startEdit, choose, hasVisibleChoices, isAsking: computed(() => panelMode.value === 'ask'), focus: refocus, getPanelRect: () => panelRoot.value?.getBoundingClientRect() })
const moreEl = ref<HTMLButtonElement | null>(null)
const clearChatEl = ref<HTMLButtonElement | null>(null)
const visibleActions = computed(() => appliedActions.value.slice(0, 3))
const hiddenActionCount = computed(() => Math.max(0, appliedActions.value.length - 3))
const appliedReceiptStatus = computed(() => {
  const ids = new Set(appliedActions.value.map(action => action.id))
  return messages.value.findLast(message => message.actions?.some(action => ids.has(action.id)))?.receiptStatus
})
const appliedPresentation = computed(() => timiActionPresentation(appliedActions.value, appliedReceiptStatus.value))
const appliedHeading = computed(() => appliedPresentation.value.compactHeading)
const pendingQuestion = computed(() => messages.value.at(-1)?.question ?? '')
let prevAppliedCount = 0
watch(appliedActions, (list) => {
  if (pendingCard.value) {
    prevAppliedCount = list.length
    return
  }
  if (!props.mobileWorkspace && list.length > 3 && list.length > prevAppliedCount) openReport()
  else if (list.length === 0) {
    if (panelMode.value === 'report') closeReport()
    else panelMode.value = 'ask'
  }
  prevAppliedCount = list.length
})
const uiStore = useUIStore()

const fieldEl = ref<HTMLTextAreaElement | null>(null)
const fieldFocused = ref(false)
const narrowed = ref(false)
const editing = ref<{ id: string; text: string } | null>(null)
const inputText = computed({
  get: () => editing.value?.text ?? draft.value,
  set: (text: string) => {
    if (editing.value) editing.value.text = text
    else draft.value = text
  },
})
const tray = ref(false)
const addAttachmentEl = ref<HTMLButtonElement | null>(null)
const loadingFile = ref(false)
const attachment = ref<ComposerAttachment | null>(null)
const fileError = ref('')
// Regeneration replaces the answer object but retains its ID. Remember the
// folded revision, not the ID, so a newly generated widget opens again.
const foldedReply = shallowRef<TimiMessage | null>(null)
const response = computed(() => {
  const last = messages.value.at(-1)
  return last?.role === 'agent' && status.value !== 'typing' ? last : null
})
const collapsed = computed(() => !!response.value && foldedReply.value === response.value)
const hasCards = computed(() => !!(response.value?.liveWidget || hasChoices.value))
const hasDetails = computed(() => hasCards.value || !!appliedActions.value.length)
const showContent = computed(() => !!(tray.value || fileError.value ||
  (response.value && hasCards.value && !collapsed.value)))
const retry = computed(() => !editing.value && status.value === 'error' && !draft.value.trim() &&
  !attachment.value && !isTimiDemo.value && !messages.value.findLast(message => message.role === 'user')?.photo)
const sendLabel = computed(() => status.value === 'typing' ? 'Остановить ответ'
  : editing.value ? 'Сохранить изменения' : retry.value ? 'Повторить запрос' : 'Отправить Тими')
const mobileSendDisabled = computed(() => status.value !== 'typing' && (voicePending.value ||
  (editing.value ? !editing.value.text.trim() : loadingFile.value || (!retry.value && !draft.value.trim() && !attachment.value))))

function toggleTray() {
  if (editing.value || demoExhausted.value || voicePending.value) return
  fieldEl.value?.blur()
  fileError.value = ''
  tray.value = !tray.value
}

function closeAttachmentTray() {
  if (!tray.value) return
  tray.value = false
  fileError.value = ''
  nextTick(() => addAttachmentEl.value?.focus({ preventScroll: true }))
}

// Native file shortcuts open the picker locally, without sending a chat turn.
function openAttachmentShortcut(text: string) {
  if (!props.mobileWorkspace || demoExhausted.value || attachment.value || loadingFile.value) return false
  const command = text.trim().toLocaleLowerCase('ru').replace(/[.!?]+$/, '').replace(/\s+/g, ' ')
    .replace(/^(?:тими[, ]+)?(?:покажи(?:те)?|открой(?:те)?|посмотреть|показать|открыть) +/, '')
  if (!['вложения', 'файл', 'фото', 'загрузить файл', 'прикрепить файл', 'добавить вложение'].includes(command)) return false
  if (!tray.value) toggleTray()
  return true
}

function startEdit(id: string, text: string) {
  if (!props.mobileWorkspace || demoExhausted.value || status.value === 'typing') return
  voice.cancel()
  voice.stopSpeech()
  tray.value = false
  panelMode.value = 'ask'
  editing.value = { id, text }
  nextTick(() => {
    resizeField()
    fieldEl.value?.focus()
  })
}

function cancelEdit() {
  editing.value = null
  nextTick(resizeField)
}

const auth = useAuthStore()
const { hasAccess: hasMediaAccess, pending: mediaAccessPending, checkFailed: mediaAccessFailed } = useSubscriptionAccess()
// A newly confirmed paid entitlement triggers a server quota refresh; never infer unlimited usage locally.
watch(hasMediaAccess, paid => {
  if (paid && timiLimited.value) void refreshQuota(true)
}, { immediate: true })
const allowMedia = computed(() => !!props.mobileWorkspace && !!auth.currentUser && hasMediaAccess.value)
const photoReason = computed(() => pendingCard.value ? 'Убери контекст карточки, чтобы отправить фото' : mediaAccessPending.value ? 'Проверяем подписку…' : mediaAccessFailed.value ? 'Не удалось проверить подписку' : 'Анализ фото доступен по подписке')
const voice = useTimiVoice({
  enabled: computed(() => allowMedia.value && (auth.authMode !== 'cloud' || auth.cloudSessionStatus === 'verified')),
  account: computed(() => auth.authMode === 'cloud' ? auth.currentUser?.id : undefined),
  onSpeechBeat: strength => emit('speechBeat', strength),
  onTranscript(text) {
    if (!allowMedia.value || status.value === 'typing' || editing.value || draft.value.trim() ||
      attachment.value || !text.trim()) return
    tray.value = false
    fileError.value = ''
    if (!messages.value.length) emit('firstSend')
    void send(text, { voice: true, onVoiceReply: voice.replyHandler() })
  },
})
const voiceError = voice.error
const voiceMode = computed<VoiceMode>(() => status.value === 'typing' && messages.value.at(-1)?.voice
  ? 'thinking' : voice.mode.value)
watch(voiceMode, mode => emit('voiceMode', mode))
const voicePending = computed(() => voice.mode.value === 'listening' || voice.mode.value === 'thinking')
const showMic = computed(() => allowMedia.value && voice.available.value && !pendingCard.value && !editing.value &&
  !retry.value && !draft.value && !loadingFile.value && !attachment.value && status.value !== 'typing')
const micLabel = computed(() => voiceMode.value === 'speaking' ? 'Остановить озвучивание'
  : voiceMode.value === 'listening' ? 'Закончить запись' : 'Сказать Тими')
const mobilePlaceholder = computed(() => voice.preparing.value ? 'Включаю микрофон…' : voice.mode.value === 'listening' ? 'Говори…'
  : voice.mode.value === 'thinking' ? (status.value === 'typing' ? progressLabel.value : 'Распознаю речь…') : status.value === 'typing' ? progressLabel.value : 'Написать Тими')
let origin: { id: number; x: number; y: number } | null = null

function startVoice(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !showMic.value) return
  if (voiceMode.value === 'speaking') {
    voice.stopSpeech()
    return
  }
  if (voiceMode.value === 'thinking') return
  fieldEl.value?.blur()
  tray.value = false
  origin = { id: event.pointerId, x: event.clientX, y: event.clientY }
  const button = event.currentTarget as HTMLElement
  button.setPointerCapture(event.pointerId)
  void voice.begin()
}

function moveVoice(event: PointerEvent) {
  if (origin && event.pointerId === origin.id && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >= 70) cancelVoice()
}

function cancelVoice() {
  origin = null
  voice.cancel()
}

function releaseVoice(event: PointerEvent) {
  if (event.pointerId !== origin?.id) return
  origin = null
  voice.release()
}

function activateVoice(event: MouseEvent) {
  if (event.detail || !showMic.value) return
  if (voiceMode.value === 'speaking') voice.stopSpeech()
  else if (voiceMode.value !== 'thinking') void voice.begin()
}

const COMPOSER_VOICE_HOLD_MS = 320
type ComposerHold = { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout>; started: boolean }
let fieldPointer: ComposerHold | null = null
let ignoreComposerTap = false

function holdComposer(event: PointerEvent) {
  ignoreComposerTap = false
  if (event.pointerType === 'mouse' || !event.isPrimary || event.button !== 0 || !showMic.value || voiceMode.value !== 'idle') return
  const pointer: ComposerHold = {
    id: event.pointerId, x: event.clientX, y: event.clientY, started: false,
    timer: setTimeout(() => {
      if (fieldPointer !== pointer || !showMic.value || voiceMode.value !== 'idle') return
      pointer.started = true
      ignoreComposerTap = true
      tray.value = false
      void voice.begin()
    }, COMPOSER_VOICE_HOLD_MS),
  }
  fieldPointer = pointer
}

function moveComposerHold(event: PointerEvent) {
  const pointer = fieldPointer
  if (!pointer || event.pointerId !== pointer.id) return
  if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= (pointer.started ? 70 : 12)) cancelComposerHold()
}

function releaseComposerHold(event: PointerEvent) {
  const pointer = fieldPointer
  if (!pointer || event.pointerId !== pointer.id) return
  clearTimeout(pointer.timer)
  fieldPointer = null
  // begin() toggles an existing live recording to submit. A tap never reaches
  // this branch, and releasing before permission returns cancels cleanly.
  if (pointer.started && voice.mode.value === 'listening') void voice.begin()
}

function cancelComposerHold() {
  const pointer = fieldPointer
  if (!pointer) return
  clearTimeout(pointer.timer)
  fieldPointer = null
  ignoreComposerTap = true
  if (pointer.started) voice.cancel()
}

function tapComposer() {
  if (ignoreComposerTap) { ignoreComposerTap = false; return }
  if (!voicePending.value) focusField()
}

function resetMobileComposer() {
  cancelComposerHold()
  cancelVoice()
  voice.stopSpeech()
  voiceError.value = ''
  editing.value = null
  attachment.value = null
  tray.value = false
  fileError.value = ''
  foldedReply.value = null
}

let swipeMoved = false
let touchStartX = 0
let touchStartY = 0
let touchInScrollableField = false

function swipeThreshold(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--space-12')
  const px = Number.parseFloat(raw)
  return props.mobileWorkspace ? 26 : Number.isFinite(px) && px > 0 ? px : 48
}

function onTouchStart(event: TouchEvent) {
  const touch = event.changedTouches[0]
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  swipeMoved = false

  const field = (event.target as HTMLElement | null)?.closest<HTMLTextAreaElement>(
    '.timi-panel__input',
  )
  touchInScrollableField = Boolean(field && field.scrollHeight > field.clientHeight)
}

function onTouchEnd(event: TouchEvent) {
  if (touchInScrollableField) return

  const touch = event.changedTouches[0]
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  const threshold = swipeThreshold()
  const inApplied = Boolean(
    (event.target as HTMLElement | null)?.closest('.timi-panel__applied'),
  )

  if (inApplied) {
    if (Math.abs(dx) >= Math.abs(dy) && dx <= -threshold) {
      swipeMoved = true
      event.preventDefault()
      dismissAppliedActions()
      return
    }
    if (Math.abs(dy) > Math.abs(dx)) return
  }

  if (Math.abs(dy) < Math.abs(dx) * (props.mobileWorkspace ? 1.4 : 1)) return
  if (props.mobileWorkspace && keyboardOpen.value) return
  if (props.mobileWorkspace && !(event.target as Element | null)?.closest('.timi-panel__handle')) return
  if (Math.abs(dy) < threshold) return

  swipeMoved = true
  event.preventDefault()

  if (dy < 0) {
    uiStore.setMobileMenuHidden(false)
  } else {
    uiStore.setMobileMenuHidden(true)
  }
}

const hasChoices = computed(() => !pendingCard.value && pendingOptions.value.length > 0)

const route = useRoute()
const { isMobile } = useMobileLayout()
// Desktop floating chat owns its composer even on the profile route.
const isHeaderAnchored = computed(() => isMobile.value && route.path !== '/app')
const { launchReady } = useLaunchGate()
const boardVisible = computed(
  () => launchReady.value && (isHeaderAnchored.value || uiStore.activeNav === 'board' || (!isMobile.value && uiStore.showAiAgent)),
)

const keyboardOpen = ref(false)
const keyboardInset = ref(0)
const visualHeight = ref(0)
let focusViewportHeight = 0
let viewportMeasureFrame = 0

function syncKeyboardState() {
  const viewport = window.visualViewport
  const layoutHeight = document.documentElement.clientHeight || window.innerHeight
  const height = viewport?.height ?? window.innerHeight
  visualHeight.value = Math.round(height)
  const focused = document.activeElement === fieldEl.value
  // offsetTop is important when Safari pans to the focused input.
  const inset = viewport ? Math.max(0, layoutHeight - height - viewport.offsetTop) : 0
  const visualLoss = Math.max(0, layoutHeight - height)
  const layoutResized = focused && focusViewportHeight - window.innerHeight > 80
  keyboardOpen.value = isMobile.value && (
    ((focused || keyboardOpen.value) && (visualLoss > 80 || inset > 80)) || layoutResized
  )
  keyboardInset.value = keyboardOpen.value ? Math.round(inset) : 0
}

function onFieldFocus() {
  fieldFocused.value = true
  focusViewportHeight = window.innerHeight
  onViewportChange()
}

function onFieldBlur() {
  fieldFocused.value = false
  // Keep the composer above the keyboard during the closing animation.
  onViewportChange()
}

function onViewportChange() {
  syncKeyboardState()
  nextTick(() => {
    measurePanel()
    cancelAnimationFrame(viewportMeasureFrame)
    viewportMeasureFrame = requestAnimationFrame(measurePanel)
  })
}

function onOrientationChange() {
  // A new orientation is not a keyboard-driven layout-height reduction.
  focusViewportHeight = 0
  onViewportChange()
}
function openReport() {
  fieldEl.value?.blur()
  panelMode.value = 'report'
}

function closeReport() {
  panelMode.value = 'ask'
  nextTick(() => {
    const anchor = moreEl.value ?? (isMobile.value ? clearChatEl.value : null)
    if (anchor) anchor.focus()
    else if (!isMobile.value) fieldEl.value?.focus()
  })
}

const branches = useBranchesStore()
const cardLabel = computed(() => {
  const card = pendingCard.value
  if (!card) return ''
  return card.kind === 'task' ? `Задача «${card.title}»` : card.kind === 'branch' ? `Ветка «${card.title}»` : `Этап «${card.title}»`
})

let suggestedQuestion = ''

function detachCard() {
  pendingCard.value = null
  if (draft.value === suggestedQuestion) draft.value = ''
  suggestedQuestion = ''
  nextTick(resizeField)
}

watch([pendingCard, boardVisible], ([card, visible]) => {
  if (!card || !visible) return
  panelMode.value = 'ask'
  const question = card.kind === 'task'
    ? `С чего начать задачу «${card.title}»?`
    : card.kind === 'branch' ? `Какие следующие шаги в ветке «${card.title}»?` : `Как разбить этап «${card.title}» на задачи?`
  if (!draft.value.trim() || draft.value === suggestedQuestion) draft.value = question
  suggestedQuestion = question
  nextTick(() => {
    resizeField()
    fieldEl.value?.focus()
  })
}, { immediate: true, flush: 'post' })

watch(() => branches.activeBoardId, detachCard)
watch([() => branches.activeBoardId, () => auth.currentUser?.id, () => props.mobileWorkspace, activeChatId, isTimiDemo], resetMobileComposer)
watch(allowMedia, enabled => {
  if (!enabled && attachment.value?.kind === 'photo') attachment.value = null
})
watch(() => uiStore.activeNav, (section) => {
  if (isMobile.value && section !== 'board') {
    detachCard()
    cardOpener.value = null
  }
})

onMounted(() => {
  if (panelRoot.value && typeof ResizeObserver !== 'undefined') {
    panelObserver = new ResizeObserver(measurePanel)
    panelObserver.observe(panelRoot.value)
  }
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('orientationchange', onOrientationChange)
  onViewportChange()
  window.visualViewport?.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('scroll', onViewportChange)
})

onBeforeUnmount(() => {
  panelObserver?.disconnect()
  cancelComposerHold()
  cancelAnimationFrame(panelMeasureFrame)
  cancelAnimationFrame(viewportMeasureFrame)
  const opener = cardOpener.value
  cardOpener.value = null
  detachCard()
  if (opener?.isConnected) nextTick(() => opener.focus({ preventScroll: true }))
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('orientationchange', onOrientationChange)
  window.visualViewport?.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('scroll', onViewportChange)
})

watch(hasChoices, () => nextTick(onViewportChange))

// Report actual visibility: a folded mobile drawer or attachment tray must not suppress
// the sole copy of a question in the chat feed.
function hasVisibleChoices() {
  if (props.docked || panelMode.value !== 'ask' || !hasChoices.value) return false
  if (!props.mobileWorkspace) return true
  return !!response.value && !collapsed.value && !tray.value && !editing.value && showContent.value
}

function choose(option: string) {
  if (demoExhausted.value || voicePending.value || (timiLimited.value && status.value === 'typing')) return
  voice.stopSpeech()
  if (openAttachmentShortcut(option)) return
  askOption(option)
  nextTick(resizeField)
}

const isCompact = computed(() => narrowed.value || messages.value.length > 0)
const isClearDisabled = computed(() => messages.value.length === 0 || (props.mobileWorkspace && status.value === 'typing'))
const isSendDisabled = computed(() => !draft.value.trim())
const composerOrb = ref<{ playBurst: () => void } | null>(null)
const showDockNotice = computed(() => !!props.docked && !!props.dockNotice && !draft.value)

function focusField() {
  if (swipeMoved) {
    swipeMoved = false
    return
  }
  fieldEl.value?.focus()
}

function refocus() {
  nextTick(() => fieldEl.value?.focus())
}

const MAX_INPUT_LINES = 3.5

function resizeField() {
  const el = fieldEl.value
  if (!el) return
  el.style.blockSize = 'auto'
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 44
  const style = getComputedStyle(el)
  const padding = (Number.parseFloat(style.paddingBlockStart) || 0) + (Number.parseFloat(style.paddingBlockEnd) || 0)
  const max = props.mobileWorkspace ? 132 : lineHeight * MAX_INPUT_LINES + padding
  el.style.blockSize = `${Math.min(el.scrollHeight, max)}px`
}

watch(inputText, () => nextTick(resizeField))

function onInput() {
  narrowed.value = true
  fileError.value = ''
  resizeField()
}

const firstUserMessage = computed(() =>
  messages.value.find((message) => message.role === 'user'),
)
const topic = computed(() => {
  if (status.value === 'error') return TIMI_ERROR_TOPIC
  if (status.value === 'typing') return progressLabel.value
  return isMobile.value ? firstUserMessage.value?.text ?? '' : ''
})

function handleComposerEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  void submit(event)
}

async function submit(event?: Event) {
  if (event instanceof KeyboardEvent && event.isComposing) return
  if (auth.authMode === 'cloud' && auth.currentUser && auth.cloudSessionStatus !== 'verified') {
    fileError.value = 'Не удалось подтвердить аккаунт. Обновите страницу для сверки с облаком и повторите запрос.'
    return
  }
  if (demoExhausted.value || voicePending.value || loadingFile.value) return
  if ((props.mobileWorkspace || timiLimited.value) && status.value === 'typing') return
  voice.stopSpeech()
  if (editing.value) {
    const { id, text } = editing.value
    if (!text.trim()) return
    cancelEdit()
    void editUserMessage(id, text)
    return
  }
  const file = attachment.value
  if (openAttachmentShortcut(draft.value)) {
    draft.value = ''
    return
  }
  if (file?.kind === 'photo') {
    if (!allowMedia.value || pendingCard.value) return
    fileError.value = ''
    tray.value = false
    const prompt = draft.value
    if (!messages.value.length) emit('firstSend')
    const error = await analyzePhoto(file.url.slice(file.url.indexOf(',') + 1), prompt)
    if (attachment.value !== file) return
    if (error) {
      fileError.value = error
      return
    }
    attachment.value = null
    if (draft.value === prompt) draft.value = ''
    nextTick(resizeField)
    return
  }
  if (props.mobileWorkspace && retry.value) {
    void retryLast(voice.replyHandler())
    return
  }
  const text = file
    ? [draft.value.trim(), '\nФайл «' + file.name + '»:\n' + file.text].join('\n').trim()
    : draft.value.trim()
  if (file && text.length > 2000) {
    fileError.value = 'Сообщение с файлом должно быть не длиннее 2000 символов.'
    return
  }
  if (!text) return
  if (pendingCard.value) {
    if (status.value === 'typing' || pendingCard.value.boardId !== branches.activeBoardId) return
    send(text, { card: pendingCard.value })
    detachCard()
  } else {
    if (props.mobileWorkspace && !messages.value.length) emit('firstSend')
    send(text)
  }
  composerOrb.value?.playBurst()
  attachment.value = null
  fileError.value = ''
  tray.value = false
  draft.value = ''
  nextTick(resizeField)
}

function handleClear() {
  draft.value = ''
  narrowed.value = false
  clear()
  resetMobileComposer()
  detachCard()
  refocus()
  nextTick(resizeField)
}

watch(activeChatId, () => {
  draft.value = ''
  narrowed.value = false
})

watch(activeChatId, detachCard)
</script>

<style scoped lang="scss">
.timi-panel {
  --base-accent: var(--timi-accent, var(--color-accent));
  --accent-ink: lch(from var(--base-accent) calc((60 - l) * infinity) 0 0deg);
  --adaptive-icon-color: color-mix(in srgb, var(--base-accent) 90%, var(--accent-ink));
  --input-text-ink: var(--color-text-primary);
  position: fixed;
  inset-inline: 0;
  inset-block-end: calc(var(--board-tabbar-height) + 3px);
  z-index: 10;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--space-2);
  inline-size: min(100%, 720px);
  margin-inline: auto;
  
  block-size: 40dvh;
  min-block-size: 190px;

  padding: var(--space-3);
  border-radius: var(--radius-agent);
  color: var(--timi-ink, var(--color-text-primary));
  user-select: none;
  touch-action: manipulation;
  overflow: hidden;
  @include ui-clear-glass;
  transition: inset-block-end var(--duration-normal) var(--ease-emphasized), block-size var(--duration-normal) var(--ease-emphasized);
  animation: timi-panel-in var(--duration-slow) var(--ease-emphasized);

  &.is-offscreen {
    display: none;
  }


  @include mobile {
    position: fixed;
    inset-inline: 0;
    inset-block-end: calc(
      var(--board-tabbar-height) + var(--space-1) - 1px +
        env(safe-area-inset-bottom, 0px)
    );
    // Keep permission notices and modal sheets above the fixed mobile composer.
    z-index: calc(var(--z-sticky) + 40);
    inline-size: min(100%, 720px);
    margin-inline: auto;
    margin-block-end: 0;
    block-size: 40dvh;
    min-block-size: 190px;
    max-block-size: 60dvh;

    &.has-choices {
      block-size: min(60dvh, 560px);
      max-block-size: 60dvh;
    }

    &.is-compact {
      block-size: 20dvh;
      min-block-size: 140px;
    }

    &.is-menu-hidden:not(.is-header-anchored) {
      inset-block-end: 0;
      padding-block-end: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
      border-end-start-radius: 0;
      border-end-end-radius: 0;
    }

    &.is-keyboard-open.is-menu-hidden:not(.is-header-anchored) {
      inset-block-end: var(--timi-keyboard-inset, 0px);
    }

    &.is-keyboard-open {
      block-size: auto;
      min-block-size: 0;
      max-block-size: none;
      transition: none;
    }

    &.is-compact:has(.timi-panel__applied) {
      block-size: auto;
      max-block-size: 60dvh;
    }

    &.has-choices .timi-panel__applied {
      order: -1;
    }

    .timi-panel__choices {
      flex: 0 0 auto;
      max-block-size: none;
      overflow-y: auto;
    }

    &.has-choices {
      block-size: auto;
      max-block-size: 60dvh;
      overflow-y: auto;
      overscroll-behavior: contain;

      .timi-panel__choices {
        max-block-size: 34dvh;
      }
    }

    .timi-panel__body {
      flex: 0 0 auto;
      min-block-size: 0;
      margin-block-start: 0;
    }
  }

  &.is-header-anchored {
    inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
    inset-block-end: auto;
    inset-inline-start: auto;
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    inline-size: min(440px, calc(100dvw - var(--space-6)));
    max-inline-size: none;
    block-size: min(70dvh, 640px);
    max-block-size: none;
    margin-inline: 0;

    &.is-compact {
      block-size: auto;
      max-block-size: none;
    }

    &.is-report {
      block-size: auto;
      max-block-size: min(70dvh, 640px);
    }
  }

  &.is-compact {
    block-size: 20dvh;
    min-block-size: 140px;
    max-block-size: min(20dvh, 200px);
  }

  &.has-choices {
    block-size: auto;
    min-block-size: 0;
    max-block-size: min(46dvh, 360px);
  }

  &.is-report {
    block-size: auto;
    min-block-size: 0;
    max-block-size: min(60dvh, 560px);
  }

  &.is-thinking {
    border-color: var(--base-accent);
    box-shadow: 0 0 var(--space-4) color-mix(in srgb, var(--base-accent) 24%, transparent);
  }
}

@keyframes timi-panel-in {
  from {
    opacity: 0;
    transform: translateY(var(--space-6));
  }
}

.timi-panel__top {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  user-select: none;
  flex-shrink: 0;
}

.timi-panel__choices {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 0 1 auto;
  min-block-size: 0;
  max-block-size: min(52dvh, 420px);
  padding-block: var(--space-1);
  scroll-padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;

  @include hide-scrollbar;
}

.timi-choice-enter-active {
  transition:
    opacity var(--duration-normal) var(--ease-standard) var(--duration-fast),
    transform var(--duration-normal) var(--ease-standard) var(--duration-fast);
}

.timi-choice-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.timi-choice-enter-from,
.timi-choice-leave-to {
  opacity: 0;
  transform: translateY(var(--space-2));
}

.timi-applied-enter-active {
  transition:
    opacity var(--duration-normal) var(--ease-emphasized) var(--duration-fast),
    transform var(--duration-normal) var(--ease-emphasized) var(--duration-fast);
}

.timi-applied-leave-active {
  position: absolute;
  inset-inline-start: var(--space-3);
  max-inline-size: calc(100% - var(--space-6));
  transition:
    opacity var(--duration-fast) var(--ease-standard);
}

.timi-applied-enter-from {
  opacity: 0;
  transform: translateY(var(--space-2));
}

.timi-applied-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .timi-choice-enter-active,
  .timi-choice-leave-active,
  .timi-applied-enter-active,
  .timi-applied-leave-active {
    transition: none;
  }
}

.timi-panel__icon {
  color: var(--adaptive-icon-color);
  flex-shrink: 0;

  &--error {
    color: var(--color-error);
  }
}

.timi-panel__round {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-1) 85%, var(--base-accent));
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--color-surface-2) 70%, var(--base-accent));
      border-color: var(--adaptive-icon-color);
    }
  }
}

.timi-panel__status {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  min-inline-size: 0;

  &.is-error .timi-panel__word-text {
    color: var(--color-error);
  }
}

.timi-panel__trail {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  inline-size: 100%;
  block-size: var(--space-1);
  overflow: hidden;

  i {
    inline-size: calc(var(--space-1) / 1.5);
    block-size: calc(var(--space-1) / 1.5);
    border-radius: var(--radius-full);
    background: var(--adaptive-icon-color);
    box-shadow: 0 0 8px color-mix(in srgb, var(--base-accent) 50%, transparent);
  }

  &.is-typing .timi-panel__runner {
    opacity: 1;
    animation: timi-runner calc(var(--duration-slow) * 4) var(--ease-standard) infinite;
  }
}

.timi-panel__runner {
  position: absolute;
  inset-block-start: calc((var(--space-1) - 2px) / 2);
  inset-inline-start: 0;
  inline-size: 40%;
  block-size: 2px;
  background: var(--base-accent);
  opacity: 0;
  box-shadow: 0 0 10px var(--base-accent);
}

@keyframes timi-runner {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(260%);
  }
}

.timi-panel__word {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-inline-size: 0;
  inline-size: 100%;
}

.timi-panel__context {
  min-block-size: var(--touch-target);
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--input-text-ink);
  cursor: pointer;

  &:hover {
    background: var(--color-surface-2);
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  svg {
    flex-shrink: 0;
  }
}

.timi-panel__word-text {
  font-size: var(--text-lg);
  font-weight: var(--weight-medium);
  line-height: 1.2;
  @include text-ellipsis;
  color: var(--input-text-ink);
}

.timi-panel__applied {
  @include card-surface-surface;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-1);
  inline-size: 100%;
  flex-shrink: 0;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  text-align: start;
}

.timi-panel__applied-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-primary);
  font-size: var(--text-md);
  padding-block-end: var(--space-2);
  border-block-end: var(--ui-border);

  span {
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

.timi-panel__applied-list {
  display: grid;
  min-inline-size: 0;
}

.timi-panel__applied-item {
  display: grid;
  grid-template-columns: var(--space-7) minmax(0, 1fr) var(--space-7);
  align-items: center;
  gap: var(--space-1);
  inline-size: 100%;
  min-block-size: var(--space-9);
  padding-block: var(--space-1);
  color: var(--input-text-ink);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);

  &.is-warn {
    color: var(--color-warning);
  }
}

.timi-panel__applied-item + .timi-panel__applied-item {
  border-block-start: var(--ui-border);
}

.timi-panel__applied-icon {
  @include card-head-icon;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  color: var(--color-text-secondary);
}

.timi-panel__applied-text {
  min-inline-size: 0;
  overflow-wrap: break-word;
  text-align: start;
}

.timi-panel__applied-more {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: var(--space-1);
  min-block-size: var(--touch-target);
  padding: 0 var(--space-2);
  border: 0;
  background: transparent;
  font: inherit;
  font-size: var(--text-xs);
  text-decoration: none;
  cursor: pointer;
  color: var(--color-text-secondary);
}

.timi-panel__undo {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  justify-self: end;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--glass-surface) 55%, transparent);
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard);

  &::before {
    content: '';
    position: absolute;
    inset: calc((var(--space-6) - var(--touch-target)) / 2);
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--base-accent) 12%, transparent);
      border-color: var(--adaptive-icon-color);
    }
  }
}

.timi-panel__undo-icon {
  flex-shrink: 0;
}

.timi-panel__body {
  display: flex;
  flex: 1;
  align-items: flex-end;
  gap: var(--space-2);
  min-block-size: 0;
  margin-block-start: auto;
}

.timi-panel__composer-field { display: contents; }

.timi-panel.is-docked .timi-panel__composer-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-inline-size: 0;
  align-items: center;

  > * { grid-area: 1 / 1; }
  > textarea { inline-size: 100%; }
}

.timi-panel__inline-notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  overflow: hidden;
  pointer-events: none;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: var(--leading-normal);

  > svg { flex: none; }

  > span {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &.is-error { color: var(--color-error); }
}

.timi-panel__input {
  box-sizing: border-box;
  flex: 1;
  min-inline-size: 0;
  min-block-size: var(--touch-target);
  max-block-size: calc(var(--touch-target) * 3.5);
  padding-block: var(--space-2);
  padding-inline: var(--space-2) 0;
  border: none;
  background: transparent;
  color: var(--input-text-ink);
  font: inherit;
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  resize: none;
  overflow-y: auto;
  overflow-wrap: break-word;
  touch-action: manipulation;

  &.has-inline-notice { caret-color: transparent; }

  &::placeholder {
    color: color-mix(in srgb, var(--input-text-ink) 55%, transparent);
    font-size: var(--text-md);
  }

  &:focus {
    outline: none;
  }
}

.timi-panel__send {
  --timi-send-size: var(--control-height-sm);
  flex: 0 0 var(--timi-send-size);
  inline-size: var(--timi-send-size);
  block-size: var(--timi-send-size);
  min-block-size: var(--timi-send-size);
  padding: 0;
  border-radius: var(--radius-full);
  touch-action: manipulation;

  &:disabled {
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
    opacity: 1;
  }

  @media (pointer: coarse), (max-width: 767px) {
    --timi-send-size: var(--touch-target);
  }
}

.timi-panel__send--cancel {
  border: var(--ui-border);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
}

.timi-panel__send-icon { flex-shrink: 0; }

.timi-panel__quota,
.timi-panel__feedback,
.timi-panel__editing,
.timi-panel__file-error {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.timi-panel__quota {
  text-align: center;
  text-wrap: balance;
}

.timi-panel__countdown {
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.timi-panel__limit {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
@media (prefers-reduced-motion: reduce) {
  .timi-panel {
    animation: none;
  }

  .timi-panel::before,
  .timi-panel::after {
    animation: none;
  }

  .timi-panel.is-compact {
    transition: none;
  }

  .timi-panel__trail.is-typing .timi-panel__runner {
    animation: none;
    transform: none;
    inline-size: 100%;
  }
}

@include desktop {
  .timi-panel,
  .timi-panel.is-compact,
  .timi-panel.is-menu-hidden {
    position: relative;
    inset: auto;
    inline-size: auto;
    margin-inline: 0;
    block-size: auto;
    min-block-size: 0;
    max-block-size: none;
    border-radius: calc(var(--radius-lg) + var(--space-2)) calc(var(--radius-lg) + var(--space-2)) 0 0;
    border-block-start: 1px solid color-mix(in srgb, var(--base-accent) 25%, transparent);
  }

  .timi-panel.is-header-anchored,
  .timi-panel.is-header-anchored.is-compact {
    position: fixed;
    inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
    inset-block-end: auto;
    inset-inline-start: auto;
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    inline-size: min(440px, calc(100dvw - var(--space-6)));
    block-size: min(70dvh, 640px);
    max-block-size: none;
    margin-inline: 0;
    border-radius: var(--radius-agent);
    border-block-start: 1px solid color-mix(in srgb, var(--base-accent) 25%, transparent);
  }

  .timi-panel.is-report {
    block-size: auto;
    max-block-size: min(60dvh, 560px);
  }

  .timi-panel.is-header-anchored.is-report {
    block-size: auto;
    max-block-size: min(70dvh, 640px);
  }
}

.timi-panel {
  border: var(--ui-border);
  border-radius: var(--radius-xl);
  .timi-panel__input:focus-visible {
    box-shadow: none;
    caret-color: var(--color-text-primary);
  }
  .timi-panel__body {
    align-items: flex-end;
    padding: var(--space-1);
    background: transparent;
    border-radius: var(--radius-lg);
  }
  .timi-panel__input::placeholder { color: var(--color-text-secondary); }
}

@include mobile {
  .timi-panel:not(.is-report):not(.has-choices) {
    block-size: auto;
    min-block-size: 0;
    max-block-size: min(60dvh, max(var(--space-16), calc(var(--timi-visual-height, 100dvh) - var(--space-16))));
    overflow-y: auto;
  }
  .timi-panel { inline-size: calc(100% - var(--space-4)); }
  .timi-panel.is-keyboard-open { inset-block-end: var(--timi-keyboard-inset, 0px); }
}

@include mobile {
  .timi-panel.is-mobile-workspace {
    inline-size: min(
      700px,
      calc(100% - max(var(--space-2), env(safe-area-inset-left, 0px)) - max(var(--space-2), env(safe-area-inset-right, 0px)))
    );
    --timi-lens-accent: var(--color-accent);
    --timi-lens-radius: var(--space-10);

    gap: 0;
    isolation: isolate;
    padding-block-start: var(--space-3);
    padding-block-end: var(--timi-composer-bottom-inset);
    padding-inline: var(--space-2);
    border-radius: var(--timi-lens-radius);
    background: transparent;
    -webkit-backdrop-filter: var(--glass-agent-filter);
    backdrop-filter: var(--glass-agent-filter);
    box-shadow: none;

    @supports (color: hsl(from red h s l)) {
      --timi-lens-accent: hsl(from var(--color-accent) h calc(min(100, s * 1000)) l);
    }

    &.is-motion-enabled:not(.is-keyboard-open) {
      transition:
        inset-block-end var(--duration-normal) var(--ease-emphasized),
        inline-size var(--duration-normal) var(--ease-emphasized),
        border-radius var(--duration-normal) var(--ease-emphasized),
        padding-block-end var(--duration-normal) var(--ease-emphasized);
    }

    &.is-menu-hidden:not(.is-header-anchored):not(.is-keyboard-open) {
      --timi-lens-radius: clamp(30px, calc(11.1vmin + env(safe-area-inset-bottom, 0px) * 0.6), 64px);
      inline-size: 100%;
      padding-block-end: max(var(--space-1), calc(env(safe-area-inset-bottom, 0px) - var(--space-2)));
      border-end-start-radius: var(--timi-lens-radius);
      border-end-end-radius: var(--timi-lens-radius);

      .timi-panel__top {
        padding-block-start: var(--space-1);
        padding-inline: var(--space-2);
      }

      .timi-panel__body { padding-inline: var(--space-2); }
    }

    &.is-keyboard-open,
    &.is-menu-hidden.is-keyboard-open:not(.is-header-anchored) {
      inset-block-end: calc(var(--timi-keyboard-inset) + var(--space-1));
      max-block-size: max(var(--space-16), calc(var(--timi-visual-height, 100dvh) - var(--touch-target)));
      padding-block-start: var(--space-1);

      .timi-panel__input {
        min-block-size: var(--touch-target);
        max-block-size: 88px;
        padding-block-start: var(--space-2);
      }
    }

    &.is-keyboard-compact {
      .timi-panel__top:not(:has(.timi-panel__context, .timi-panel__quota)) { display: none; }
    }

    .timi-panel__lens {
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: inherit;
      background: linear-gradient(
        to bottom right,
        color-mix(in srgb, var(--timi-lens-accent) 26%, transparent),
        color-mix(in srgb, var(--timi-lens-accent) 18%, transparent) 53%,
        color-mix(in srgb, var(--timi-lens-accent) 24%, transparent)
      );
      box-shadow: inset 0 0 var(--space-8) 1px color-mix(in srgb, var(--timi-lens-accent) 58%, transparent);
      opacity: 0.96;
      pointer-events: none;
    }

    &:focus-within .timi-panel__lens { opacity: 0.98; }

    &.is-thinking {
      border-color: var(--ui-border-color);
      box-shadow: none;
    }

    &.is-thinking.is-motion-enabled .timi-panel__lens {
      animation: timi-lens-pulse 1.05s ease-in-out infinite alternate;
    }

    .timi-panel__top {
      justify-content: space-between;
      min-block-size: var(--space-11);
      padding-inline: var(--space-1);
    }

    .timi-panel__status:has(.timi-panel__context) { z-index: 2; }

    .timi-panel__drawer {
      display: grid;
      grid-template-rows: 0fr;
      min-block-size: 0;
      flex-shrink: 1;
      overflow: hidden;
      &.is-expanded { grid-template-rows: 1fr; }
    }

    .timi-panel__scroll {
      min-block-size: 0;
      max-block-size: min(265px, max(0px, calc(60dvh - var(--space-16) - var(--space-16))));
      overflow-y: auto;
      overscroll-behavior: contain;
      @include hide-scrollbar;
    }

    .timi-panel__content {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      padding: 0 var(--space-1) var(--space-2);

      .timi-panel__choices {
        max-block-size: none;
        overflow: visible;
      }
    }

    .timi-panel__feedback,
    .timi-panel__file-error {
      padding: var(--space-1) var(--space-2) 0;
      overflow-wrap: anywhere;
    }
    .timi-panel__file-error { color: var(--color-error); }

    .timi-panel__editing {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-inline-start: var(--space-2);
    }

    .timi-panel__body {
      flex-shrink: 0;
      gap: var(--space-2);
      padding: 0 var(--space-1);
      background: transparent;
    }

    .timi-panel__composer-field {
      position: relative;
      display: flex;
      flex: 1;
      min-inline-size: 0;
    }

    .timi-panel__voice-hold {
      position: absolute;
      inset: 0;
      border: 0;
      background: transparent;
      touch-action: none;
    }

    .timi-panel__input {
      inline-size: 100%;
      min-block-size: calc(var(--space-16) + 2px);
      max-block-size: 132px;
      padding-block-start: var(--timi-composer-toolbar-inset);
      padding-block-end: var(--space-2);
      padding-inline: var(--space-2);
      line-height: var(--timi-conversation-leading);
      scrollbar-width: none;

      &:focus-visible { @include input-focus; }
    }

    @media (prefers-reduced-motion: no-preference) {
      &.is-motion-enabled .timi-panel__input { transition: block-size var(--duration-timi-conversation) var(--ease-emphasized); }
      &.is-motion-enabled .timi-panel__drawer { transition: grid-template-rows var(--duration-timi-conversation) var(--ease-emphasized); }
    }

    .timi-panel__round,
    .timi-panel__send {
      border: var(--ui-border);
      background: transparent;
      color: var(--color-text-primary);
    }

    .timi-panel__round {
      inline-size: var(--space-11);
      block-size: var(--space-11);
      color: var(--color-text-secondary);
    }

    .timi-panel__fold {
      align-self: flex-end;
      position: relative;
      margin-inline-end: var(--space-2);
      inline-size: var(--space-9);
      block-size: var(--space-9);

      &::before {
        position: absolute;
        inset: calc((var(--space-9) - var(--touch-target)) / 2);
        content: '';
      }
    }

    .timi-panel__icon:not(.timi-panel__icon--error) { color: currentColor; }

    .timi-panel__send {
      --timi-send-size: var(--space-12);
      display: grid;
      place-items: center;
      cursor: pointer;

      &:not(:disabled, .timi-panel__mic),
      &[aria-pressed='true'] {
        border-color: var(--color-accent);
        background: transparent;
        color: var(--color-text-primary);
      }

      &:disabled { opacity: 0.55; }
      &:focus-visible { @include input-focus; }
    }

    .timi-panel__mic {
      border-color: var(--color-accent);
      touch-action: none;
    }
    .timi-panel__stop {
      inline-size: 13px;
      block-size: 11px;
      border-radius: 3px;
      background: currentColor;
    }

    @media (prefers-reduced-transparency: reduce) {
      background: var(--color-surface-1);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }

  .timi-panel__handle {
    position: absolute;
    inset-block-start: var(--space-3);
    inset-inline: 0;
    z-index: 1;
    display: grid;
    inline-size: calc(var(--space-12) * 2 - var(--space-1));
    block-size: var(--space-11);
    justify-items: center;
    align-items: start;
    margin-inline: auto;
    touch-action: none;
    padding: 0;
    border: 0;
    border-radius: var(--radius-full);
    background: transparent;
    cursor: pointer;

    > span {
      inline-size: 27px;
      block-size: 3px;
      margin-block-start: 1px;
      border-radius: var(--radius-full);
      background: var(--color-text-secondary);
      opacity: 0.5;
      pointer-events: none;
    }

    &:focus-visible { @include input-focus; }
  }
}

@include desktop {
  .timi-panel.is-docked {
    --timi-dock-action-size: var(--space-8);
    --timi-dock-action-inset: var(--space-2);

    @media (pointer: coarse) {
      --timi-dock-action-size: var(--touch-target);
    }

    .dock-action,
    .timi-panel__send {
      flex: 0 0 var(--timi-dock-action-size);
      inline-size: var(--timi-dock-action-size);
      block-size: var(--timi-dock-action-size);
      min-block-size: var(--timi-dock-action-size);
    }
    position: relative;
    inset: auto;
    inline-size: 100%;
    block-size: auto;
    min-block-size: 0;
    max-block-size: none;
    flex-shrink: 0;
    padding: var(--space-1) var(--space-2) var(--space-2);
    gap: var(--space-1);
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    overflow: visible;
    animation: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;

    .timi-panel__body {
      align-items: flex-end;
      gap: var(--space-1);
      padding-block: 0;
      padding-inline: var(--timi-dock-action-inset);
      background: transparent;
    }

    .timi-panel__input {
      padding-inline: 0;
      padding-block: var(--space-2);
      line-height: var(--space-7);
      &:focus { box-shadow: none; }
    }

    .dock-action,
    .timi-panel__send {
      margin-block-end: max(0px, calc((var(--touch-target) - var(--timi-dock-action-size)) / 2));
    }

    .timi-panel__applied {
      padding: var(--space-2);
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }

    .timi-panel__applied-head { border: 0; }

    .timi-panel__applied-icon {
      border: 0;
      background: transparent;
      box-shadow: none;
    }

    .timi-panel__top { padding-inline: var(--space-3); }
    .dock-action {
      --timi-avatar-token-size: var(--timi-dock-action-size);
    }
  }

  .dock-action {
    display: inline-grid;
    place-items: center;
    flex: none;
  }

}
@keyframes timi-lens-pulse {
  from { opacity: 0.74; }
  to { opacity: 0.995; }
}

@media (prefers-reduced-motion: reduce) {
  .timi-panel.is-mobile-workspace.is-motion-enabled,
  .timi-panel.is-mobile-workspace.is-motion-enabled .timi-panel__input {
    transition: none;
  }

  .timi-panel.is-mobile-workspace.is-thinking.is-motion-enabled .timi-panel__lens {
    animation: none;
  }
}
</style>
