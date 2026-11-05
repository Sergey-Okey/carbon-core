<template>
  <div class="agent-composer">
    <textarea
      ref="inputEl"
      v-model="text"
      class="agent-input"
      rows="1"
      maxlength="2000"
      :placeholder="placeholder"
      aria-label="Сообщение агенту"
      @keydown.enter.exact.prevent="emit('submit')"
      @input="resizeComposer"
    />
    <AppButton type="submit" variant="primary" icon-only :disabled="!canSubmit" aria-label="Отправить">
      <ArrowUp :size="18" />
    </AppButton>
  </div>
</template>

<script setup lang="ts">
import { ArrowUp } from 'lucide-vue-next'

// Композер — первый в DOM и в порядке фокуса (order задаёт панель): открытие
// панели всегда начинается с поля ввода. Enter отправляет, Shift+Enter —
// перенос строки; кнопка уходит через submit формы-панели.
const props = defineProps<{
  placeholder: string
  busy: boolean
}>()

const emit = defineEmits<{
  (e: 'submit'): void
}>()

const text = defineModel<string>({ required: true })
const inputEl = ref<HTMLTextAreaElement | null>(null)

const canSubmit = computed(() => text.value.trim().length > 1 && !props.busy)

// Предельная высота композера — из CSS (max-height), а не из числа в скрипте.
function composerCap(el: HTMLTextAreaElement) {
  const maxHeight = Number.parseFloat(getComputedStyle(el).maxHeight)
  return Number.isFinite(maxHeight) ? maxHeight : Number.POSITIVE_INFINITY
}

// Кадр отложенного роста: новый ввод отменяет предыдущий, иначе два RAF-записа
// одной высоты дерутся между собой.
let composerFrame = 0

function resizeComposer() {
  const el = inputEl.value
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

// Программная смена текста (чип-подсказка, черновик из доски, возврат после
// неудачи) не даёт `input` — поле подгоняем по watcher'у модели.
watch(text, () => {
  nextTick(resizeComposer)
})

onMounted(() => {
  nextTick(resizeComposer)
})

onBeforeUnmount(() => {
  if (composerFrame) {
    window.cancelAnimationFrame(composerFrame)
    composerFrame = 0
  }
})

defineExpose({
  focus() {
    inputEl.value?.focus()
  },
  resize() {
    resizeComposer()
  },
})
</script>

<style scoped lang="scss">
.agent-composer {
  // Композер — пятый блок визуально, но первый в DOM: порядок задаёт order.
  @include nest-shell(var(--radius-md), var(--space-2));

  position: relative;
  z-index: 1;
  order: 5;
  display: flex;
  align-items: flex-end;
  flex: 0 0 auto;
  gap: var(--space-2);
  margin: 0 var(--panel-padding) var(--panel-gap);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-2) 62%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-text-primary) 13%, transparent);
  transition: border-color var(--transition-standard);

  &:focus-within {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
  }
}

.agent-input {
  @include form-control;

  flex: 1;
  min-width: 0;
  max-height: 8rem;
  padding-inline: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  resize: none;
  transition: height var(--duration-fast) var(--ease-standard);

  &::placeholder {
    color: var(--color-text-muted);
  }

  &:focus {
    outline: none;
  }
}

@include mobile {
  // Кнопка отправки — цель пальца: не меньше 44 px.
  :deep(.agent-composer .app-button) {
    min-height: var(--touch-target);
    min-width: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-composer {
    transition: none;
  }

  .agent-input {
    transition: none;
  }
}
</style>
