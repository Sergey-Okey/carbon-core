<template>
  <div class="agent-composer" :class="{ 'is-waiting': busy }">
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
    <AppButton
      type="button"
      variant="primary"
      icon-only
      :disabled="!canSubmit"
      aria-label="Отправить"
      @click="emit('submit')"
    >
      <ArrowUp :size="18" />
    </AppButton>
  </div>
</template>

<script setup lang="ts">
import { ArrowUp } from 'lucide-vue-next'

// Композер — последний блок панели и в DOM, и в порядке фокуса (вид снимка
// 06.10). Enter отправляет, Shift+Enter — перенос строки; кнопка — обычный
// type="button" с явным emit: корень композера не форма, submit-кнопка вне
// формы не порождала бы ничего.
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
  // Вид по снимку 06.10 (2b496afc): композер — остров с неоновой кромкой
  // ожидания; класс is-waiting на ряду привязан к пропсу busy.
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
  transition: height var(--duration-fast) var(--ease-standard);

  @include mobile {
    // 16px — чтобы мобильный Safari не зумил страницу при фокусе на поле.
    font-size: 16px;
  }
}

@include mobile {
  .agent-composer {
    margin-block-end: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
  }

  // Кнопка отправки — цель пальца: не меньше 44 px.
  :deep(.agent-composer .app-button) {
    min-height: var(--touch-target);
    min-width: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  // Неоновая кромка гасит анимацию сама (миксин); здесь — рост поля.
  .agent-input {
    transition: none;
  }
}
</style>
