<template>
  <div class="custom-color-picker" :class="[{ compact, inline }, `size-${size}`]"
    :data-invalid="invalid ? '' : undefined" :data-disabled="disabled ? '' : undefined">
    <div class="color-picker-stack">
      <div class="color-trigger-row">
        <button
          type="button"
          class="color-trigger"
          :class="{ active: isCustomActive }"
          :aria-label="inline ? label : undefined"
          :aria-invalid="invalid || undefined"
          aria-haspopup="dialog"
          :aria-expanded="isOpen"
          :disabled="disabled"
          @click="open"
        >
          <span
            class="color-preview"
            :style="{
              '--custom-color': modelValue,
              '--custom-ink': previewInk,
            }"
          >
            <Pipette :size="14" :stroke-width="2.4" />
          </span>
          <span v-if="!inline" class="color-trigger__copy">
            <strong>{{ label }}</strong>
            <em v-if="!compact">{{ colorCaption }}</em>
          </span>
        </button>
        <button
          v-if="!compact"
          type="button"
          class="color-save"
          :disabled="disabled || !canSaveCurrent"
          :aria-label="canSaveCurrent ? 'Сохранить в быстрые цвета' : 'Цвет уже в быстрых'"
          @click="saveCurrentToQuick"
        >
          <Bookmark :size="15" :stroke-width="2.2" />
        </button>
      </div>
      <div v-if="!compact && savedColors.length" class="quick-strip" role="group" aria-label="Быстрые цвета">
        <button
          v-for="color in savedColors"
          :key="color"
          type="button"
          class="quick-dot"
          :class="{ active: normalizeColor(modelValue) === normalizeColor(color) }"
          :style="{ '--custom-color': color }"
          :aria-label="color"
          :disabled="disabled"
          @click="emit('update:modelValue', color)"
        />
      </div>
      <p v-else-if="!compact" class="quick-empty">
        Сохранённых цветов пока нет — сохраните текущий.
      </p>
    </div>

    <AppModal v-if="isOpen" title="Свой цвет" size="sm" @close="close">
      <div class="color-modal">
        <div class="palette-row">
          <div class="palette-stage">
            <div class="palette-wheel-wrap">
              <canvas
                ref="wheelRef"
                class="palette-wheel"
                data-cursor="precision"
                role="slider"
                tabindex="0"
                aria-label="Оттенок и насыщенность цвета"
                aria-valuemin="0"
                aria-valuemax="359"
                :aria-valuenow="wheelHue"
                :aria-valuetext="wheelValueText"
                @pointerdown="pickFromPalette"
                @pointermove="pickFromPalette"
                @keydown="adjustFromWheelKeys"
              />
              <span class="palette-cursor" :style="paletteCursorStyle" />
            </div>
          </div>

          <div class="color-preview-panel">
            <div class="color-large-preview" :style="{ '--custom-color': safeDraftColor }">
              <span>{{ safeDraftColor }}</span>
            </div>
            <AppButton type="button" variant="secondary" size="lg" @click="resetToCurrentColor">
              Текущий
            </AppButton>
          </div>
        </div>

        <label class="brightness-control">
          <span>Яркость</span>
          <input
            v-model.number="brightness"
            type="range"
            min="8"
            max="100"
            :style="{ '--custom-color': safeDraftColor }"
            @input="setBrightness"
          />
        </label>

        <div class="saved-block">
          <div class="saved-block__head">
            <span>Быстрые цвета</span>
            <AppButton
              type="button"
              variant="secondary"
              size="lg"
              :disabled="!canSaveDraft"
              :aria-label="canSaveDraft ? 'Сохранить в быстрые цвета' : 'Цвет уже в быстрых'"
              @click="saveDraftToQuick"
            >
              <Bookmark :size="14" :stroke-width="2.2" />
              Сохранить
            </AppButton>
          </div>
          <div v-if="savedColors.length" class="swatch-shell saved-swatches" role="group" aria-label="Сохранённые цвета">
            <div
              v-for="color in savedColors"
              :key="`saved-${color}`"
              class="saved-swatch"
              :class="{ active: normalizeColor(draftColor) === normalizeColor(color) }"
              :style="{ '--custom-color': color }"
            >
              <button
                type="button"
                class="saved-swatch__color"
                :aria-label="color"
                @click="selectSwatch(color)"
              />
              <button
                type="button"
                class="saved-swatch__remove"
                aria-label="Удалить цвет"
                @click="removeSaved(color)"
              >
                <X :size="10" :stroke-width="2.6" />
              </button>
            </div>
          </div>
          <p v-else class="saved-empty">Выберите цвет на круге и нажмите «Сохранить».</p>
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <AppButton type="button" variant="secondary" size="lg" @click="close">Отмена</AppButton>
          <AppButton type="button" variant="primary" size="lg" :disabled="!isValidColor" @click="apply">
            Применить
          </AppButton>
        </div>
      </template>
    </AppModal>
  </div>
</template>

<script setup lang="ts">
import { Bookmark, Pipette, X } from 'lucide-vue-next'
import { contrastInk } from '~/utils/contrastColor'
import {
  readSavedColors,
  removeQuickColor,
  saveQuickColor,
} from '~/utils/savedColors'

const WHEEL_CSS = 160

const props = withDefaults(
  defineProps<{
    modelValue: string
    label?: string
    active?: boolean
    compact?: boolean
    inline?: boolean
    size?: 'sm' | 'md' | 'lg'
    // Состояния контрола из AppFormField: по умолчанию выключены, поведение прежнее.
    disabled?: boolean
    invalid?: boolean
  }>(),
  {
    label: 'Свой',
    active: false,
    compact: false,
    inline: false,
    size: 'md',
    disabled: false,
    invalid: false,
  }
)


const previewInk = ref(contrastInk(props.modelValue))
const themeTick = ref(0)
let themeObserver: MutationObserver | null = null

watch([() => props.modelValue, themeTick], () => {
  previewInk.value = contrastInk(props.modelValue)
}, { immediate: true })

onMounted(() => {
  if (typeof MutationObserver === 'undefined') return

  themeObserver = new MutationObserver(() => {
    themeTick.value += 1
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  })
})

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  themeObserver = null
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const isOpen = ref(false)
const draftColor = ref(props.modelValue)
const brightness = ref(100)
const wheelRef = ref<HTMLCanvasElement | null>(null)
const savedColors = ref(readSavedColors())
const isValidColor = computed(() => /^#[0-9a-fA-F]{6}$/.test(draftColor.value))
const safeDraftColor = computed(() => (isValidColor.value ? draftColor.value : '#d6d6d6'))
const isCustomActive = computed(() => props.active)
const colorCaption = computed(() =>
  props.modelValue.startsWith('var(') ? 'акцент' : props.modelValue
)

const canSaveDraft = computed(() => isNewQuickColor(draftColor.value))
const canSaveCurrent = computed(() => isNewQuickColor(props.modelValue))

const paletteCursorStyle = computed(() => {
  const hsv = hexToHsv(safeDraftColor.value)
  const angle = ((hsv.h - 90) * Math.PI) / 180
  const radius = hsv.s * 50

  return {
    left: `${50 + Math.cos(angle) * radius}%`,
    top: `${50 + Math.sin(angle) * radius}%`,
  }
})

const wheelHue = computed(() => Math.round(hexToHsv(safeDraftColor.value).h))
const wheelValueText = computed(() => {
  const hsv = hexToHsv(safeDraftColor.value)
  return `Оттенок ${Math.round(hsv.h)}°, насыщенность ${Math.round(hsv.s * 100)}%`
})

watch(
  () => props.modelValue,
  (value) => {
    draftColor.value = value
    syncBrightness(value)
  }
)

watch([isOpen, brightness], () => {
  if (!isOpen.value) return
  nextTick(drawWheel)
})

watch(wheelRef, (canvas) => {
  if (canvas) drawWheel()
})

onMounted(() => {
  savedColors.value = readSavedColors()
})

function isNewQuickColor(color: string) {
  const hex = normalizeColor(color)
  if (!/^#[0-9a-f]{6}$/.test(hex)) return false
  return !savedColors.value.some((item) => normalizeColor(item) === hex)
}

function normalizeColor(color: string) {
  return color.trim().toLowerCase()
}

function open() {
  draftColor.value = props.modelValue
  syncBrightness(props.modelValue)
  isOpen.value = true
}

function close() {
  draftColor.value = props.modelValue
  syncBrightness(props.modelValue)
  isOpen.value = false
}

function resetToCurrentColor() {
  draftColor.value = props.modelValue
  syncBrightness(props.modelValue)
}

function selectSwatch(color: string) {
  draftColor.value = color
  syncBrightness(color)
}

function pickFromPalette(event: PointerEvent) {
  if (event.type === 'pointermove' && event.buttons === 0) return
  const canvas = wheelRef.value
  if (!canvas) return
  if (event.type === 'pointerdown') canvas.setPointerCapture(event.pointerId)

  const rect = canvas.getBoundingClientRect()
  const size = canvas.width
  const x = ((event.clientX - rect.left) / rect.width) * size
  const y = ((event.clientY - rect.top) / rect.height) * size
  const sampled = colorAt(x, y, size, brightness.value / 100)
  if (!sampled) return
  draftColor.value = sampled
}

function setBrightness() {
  if (!isValidColor.value) return
  const hsv = hexToHsv(draftColor.value)
  draftColor.value = hsvToHex(hsv.h, hsv.s, brightness.value / 100)
}

// Круг доступен с клавиатуры: стрелки водят оттенок и насыщенность,
// Shift увеличивает шаг. Иначе выбрать произвольный цвет мышью — единственный путь.
function adjustFromWheelKeys(event: KeyboardEvent) {
  const step = event.shiftKey ? 15 : 5
  const hsv = hexToHsv(safeDraftColor.value)
  let { h, s } = hsv

  if (event.key === 'ArrowLeft') h = (h - step + 360) % 360
  else if (event.key === 'ArrowRight') h = (h + step) % 360
  else if (event.key === 'ArrowUp') s = Math.min(1, s + step / 100)
  else if (event.key === 'ArrowDown') s = Math.max(0, s - step / 100)
  else return

  event.preventDefault()
  event.stopPropagation()
  draftColor.value = hsvToHex(h, s, hsv.v)
}

function syncBrightness(color: string) {
  brightness.value = Math.round(hexToHsv(isValidHex(color) ? color : '#d6d6d6').v * 100)
}

function isValidHex(color: string) {
  return /^#[0-9a-fA-F]{6}$/.test(color)
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const chroma = v * s
  const hueSector = h / 60
  const x = chroma * (1 - Math.abs((hueSector % 2) - 1))
  const m = v - chroma
  const [r, g, b] =
    hueSector < 1
      ? [chroma, x, 0]
      : hueSector < 2
        ? [x, chroma, 0]
        : hueSector < 3
          ? [0, chroma, x]
          : hueSector < 4
            ? [0, x, chroma]
            : hueSector < 5
              ? [x, 0, chroma]
              : [chroma, 0, x]

  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

function hsvToHex(h: number, s: number, v: number) {
  return rgbToHex(...hsvToRgb(h, s, v))
}

function rgbToHex(r: number, g: number, b: number) {
  return [r, g, b]
    .map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0'))
    .join('')
    .replace(/^/, '#')
}

function hexToHsv(hex: string) {
  const value = hex.replace('#', '')
  const r = parseInt(value.slice(0, 2), 16) / 255
  const g = parseInt(value.slice(2, 4), 16) / 255
  const b = parseInt(value.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const saturation = max === 0 ? 0 : delta / max
  let hue = 0

  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6
    if (max === g) hue = (b - r) / delta + 2
    if (max === b) hue = (r - g) / delta + 4
    hue *= 60
    if (hue < 0) hue += 360
  }

  return { h: hue, s: saturation, v: max }
}

function colorAt(x: number, y: number, size: number, value: number) {
  const cx = size / 2
  const cy = size / 2
  const dx = x - cx
  const dy = y - cy
  const outer = size / 2 - 1
  const dist = Math.hypot(dx, dy)
  if (dist > outer + 0.5) return ''
  const hue = (Math.atan2(dy, dx) * 180) / Math.PI + 90
  const sat = Math.min(1, dist / outer)
  return hsvToHex((hue + 360) % 360, sat, value)
}

function drawWheel() {
  const canvas = wheelRef.value
  if (!canvas) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const css = WHEEL_CSS
  const size = Math.round(css * dpr)
  if (canvas.width !== size) {
    canvas.width = size
    canvas.height = size
  }
  canvas.style.width = `${css}px`
  canvas.style.height = `${css}px`

  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(size, size)
  const data = image.data
  const value = brightness.value / 100
  const cx = size / 2
  const cy = size / 2
  const outer = size / 2 - 1

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const dist = Math.hypot(dx, dy)
      const index = (y * size + x) * 4
      if (dist > outer) {
        data[index + 3] = 0
        continue
      }
      const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360
      const sat = Math.min(1, dist / outer)
      const [r, g, b] = hsvToRgb(hue, sat, value)
      const edge = dist > outer - 1 ? Math.max(0, outer - dist) : 1
      data[index] = r
      data[index + 1] = g
      data[index + 2] = b
      data[index + 3] = Math.round(255 * edge)
    }
  }

  ctx.putImageData(image, 0, 0)
}

function saveDraftToQuick() {
  if (!isValidColor.value) return
  savedColors.value = saveQuickColor(draftColor.value)
}

function saveCurrentToQuick() {
  if (!canSaveCurrent.value) return
  savedColors.value = saveQuickColor(props.modelValue)
}

function removeSaved(color: string) {
  savedColors.value = removeQuickColor(color)
}

function apply() {
  if (!isValidColor.value) return
  emit('update:modelValue', draftColor.value)
  isOpen.value = false
}
</script>

<style scoped lang="scss">
.custom-color-picker {
  display: flex;
  width: auto;
  min-width: 0;
  max-width: 100%;

  &.compact {
    width: 100%;
  }

  &.inline {
    width: auto;
    max-width: 100%;
  }
}

.color-picker-stack {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  width: max-content;
  max-width: 100%;
  min-width: 0;
}

.color-trigger-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-2);
  min-width: 0;
  width: max-content;
  max-width: 100%;
}

.compact .color-trigger-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
}

.compact .color-picker-stack {
  width: 100%;
}

.inline {
  .color-picker-stack {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    width: auto;
  }

  .color-picker-stack,
  .color-trigger-row,
  .quick-strip {
    width: auto;
    max-width: 100%;
  }

  .color-trigger-row {
    width: auto;
    flex: 0 0 auto;
    gap: var(--space-2);
  }

  .color-trigger,
  .color-save {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    width: var(--space-9);
    height: var(--space-9);
    min-height: var(--space-9);
    padding: 0;
  }

  .color-trigger.active .color-preview {
    box-shadow:
      0 0 0 var(--focus-ring-width) var(--color-surface-1),
      0 0 0 calc(var(--focus-ring-width) * 2) var(--custom-color);
  }

  .color-preview,
  .quick-dot {
    width: var(--space-9);
    height: var(--space-9);
    border-radius: var(--radius-md);
  }

  .quick-strip {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
}

.color-trigger,
.color-save {
  margin: 0;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  box-sizing: border-box;
  box-shadow: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    box-shadow var(--transition-standard),
    opacity var(--transition-standard);
}

.color-trigger:disabled,
.color-save:disabled,
.quick-dot:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.color-trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 1 auto;
  width: auto;
  min-width: 0;
  height: var(--control-height-md);
  min-height: var(--control-height-md);
  padding: 0;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      color: var(--color-text-primary);
    }
  }

  &:active:not(:disabled) {
    color: var(--color-text-primary);
  }

  // Триггер без рамки (md, inline) тоже получает канонное кольцо —
  // индикатор фокуса один на весь интерфейс.
  &:focus-visible {
    @include focus-ring(var(--focus-ring-shadow), null);
  }
}

.compact .color-trigger {
  width: 100%;
}

// Триггер цвета — такое же поле, как AppInput и AppSelect:
// высоту, кегль, радиус и боковой инсет берёт из той же шкалы размеров.
.size-sm .color-trigger {
  height: var(--control-height-sm);
  min-height: var(--control-height-sm);
}

.size-lg:not(.inline) .color-trigger {
  height: var(--control-height-lg);
  min-height: var(--control-height-lg);
  padding-inline: var(--control-inset-lg);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  font-size: var(--text-lg);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    }
  }

  &:active:not(:disabled) {
    border-color: var(--color-accent);
    background: var(--color-surface-2);
  }

  &:focus-visible {
    border-color: var(--color-accent);
    @include focus-ring;
  }

  &[aria-invalid] {
    border-color: var(--color-error);

    &:focus-visible {
      border-color: var(--color-error);
      @include focus-ring(var(--focus-ring-shadow-error));
    }
  }

  &:disabled {
    box-shadow: none;

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        border-color: var(--ui-border-color);
      }
    }
  }
}

.size-lg .color-save {
  width: var(--control-height-lg);
  height: var(--control-height-lg);
}

.color-save {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-10);
  height: var(--space-10);
  color: var(--color-text-secondary);

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      color: var(--color-text-primary);
    }
  }
}

.color-trigger__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  text-align: left;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }

  em {
    @include text-ellipsis;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-style: normal;
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-tight);
  }
}

.color-preview {
  display: inline-grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-md);
  background: var(--custom-color);
  color: var(--custom-ink, var(--color-text-inverse));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 12%, transparent);
}

.quick-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  min-height: 0;
}

.quick-empty {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
}

.quick-dot {
  width: var(--space-8);
  height: var(--space-8);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: var(--custom-color);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 12%, transparent);
  cursor: pointer;
  transition:
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      transform: scale(1.06);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.98);
  }

  &:focus-visible {
    @include focus-ring(
      var(--focus-ring-shadow),
      inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 12%, transparent)
    );
  }

  &.active {
    box-shadow:
      0 0 0 var(--focus-ring-width) var(--color-surface-1),
      0 0 0 calc(var(--focus-ring-width) * 1.5) var(--custom-color);
  }
}

.color-modal {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.palette-row {
  display: grid;
  grid-template-columns: auto minmax(120px, 1fr);
  align-items: stretch;
  gap: var(--space-4);
  min-width: 0;
}

.palette-stage {
  @include nest-shell(var(--radius-lg), var(--space-2));
  position: relative;
  display: grid;
  place-items: center;
  width: calc(160px + var(--space-2) * 2);
  height: calc(160px + var(--space-2) * 2);
  border: var(--ui-border);
  background: var(--glass-surface);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
}

.palette-wheel-wrap {
  position: relative;
  width: 160px;
  height: 160px;
}

.palette-wheel {
  display: block;
  width: 160px;
  height: 160px;
  border: none;
  border-radius: var(--radius-full);
  cursor: crosshair;
  touch-action: none;

  &:focus-visible {
    @include focus-ring(var(--focus-ring-shadow), null);
  }
}

.palette-cursor {
  position: absolute;
  width: var(--space-4);
  height: var(--space-4);
  border: 2px solid var(--color-text-primary);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-bg) 35%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-bg) 55%, transparent);
  pointer-events: none;
  transform: translate(-50%, -50%);
}

.color-preview-panel {
  display: grid;
  grid-template-rows: 1fr auto;
  gap: var(--space-3);
  min-width: 0;

  :deep(.app-button) {
    width: 100%;
  }
}

.color-large-preview {
  @include nest-shell(var(--radius-lg), var(--space-3));
  display: flex;
  align-items: flex-end;
  justify-content: flex-start;
  min-height: var(--space-16);
  background: var(--custom-color);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent);

  span {
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-full);
    background: var(--glass-surface-strong);
    color: var(--color-text-primary);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);
  }
}

.brightness-control {
  display: grid;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);

  input {
    width: 100%;
    height: 10px;
    appearance: none;
    border-radius: var(--radius-full);
    background: linear-gradient(90deg, color-mix(in srgb, var(--color-bg) 80%, black) 0%, var(--custom-color) 100%);
    cursor: pointer;

    &:focus-visible {
      @include focus-ring(var(--focus-ring-shadow), null);
    }

    &::-webkit-slider-thumb {
      appearance: none;
      width: var(--control-glyph);
      height: var(--control-glyph);
      border: 2px solid var(--color-text-primary);
      border-radius: var(--radius-full);
      background: var(--custom-color);
      box-shadow: 0 1px 4px color-mix(in srgb, var(--color-bg) 40%, transparent);
    }

    &::-moz-range-thumb {
      width: var(--control-glyph);
      height: var(--control-glyph);
      border: 2px solid var(--color-text-primary);
      border-radius: var(--radius-full);
      background: var(--custom-color);
    }
  }
}

.swatch-shell {
  @include nest-shell(var(--radius-md), var(--space-1));
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--space-8), 1fr));
  gap: var(--space-1);
  border: var(--ui-border);
  background: var(--glass-surface);
}

.saved-swatch__color {
  @include nest-item;
  aspect-ratio: 1;
  margin: 0;
  padding: 0;
  border: none;
  background: var(--custom-color);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  cursor: pointer;

  &:focus-visible {
    @include focus-ring(
      var(--focus-ring-shadow),
      inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent)
    );
  }
}

.saved-swatch.active .saved-swatch__color {
  box-shadow:
    0 0 0 var(--focus-ring-width) var(--color-surface-1),
    0 0 0 calc(var(--focus-ring-width) * 2) var(--custom-color);
}

.saved-block {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.saved-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);

  span {
    @include text-ellipsis;
  }
}

.saved-empty {
  @include meta-text;
  margin: 0;
}

.saved-swatch {
  position: relative;
  aspect-ratio: 1;
}

.saved-swatch__color {
  width: 100%;
  height: 100%;
}

.saved-swatch__remove {
  position: absolute;
  top: 2px;
  right: 2px;
  display: grid;
  place-items: center;
  width: var(--space-4);
  height: var(--space-4);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: var(--glass-surface-strong);
  color: var(--color-text-primary);
  cursor: pointer;

  &::after {
    content: '';
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    width: var(--space-6);
    height: var(--space-6);
    transform: translate(-50%, -50%);
  }

  &:focus-visible {
    @include focus-ring(var(--focus-ring-shadow), null);
  }
}

.modal-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
  width: 100%;

  :deep(.app-button) {
    min-width: 112px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .quick-dot {
    transition: box-shadow var(--transition-standard);

    &:hover:not(:disabled),
    &:active:not(:disabled) {
      transform: none;
    }
  }
}

@include mobile {
  .custom-color-picker.inline {
    width: 100%;
  }

  .inline {
    .color-picker-stack,
    .color-trigger-row,
    .quick-strip {
      width: 100%;
    }
  }

  .color-trigger,
  .color-save {
    height: var(--touch-target);
    min-height: var(--touch-target);
  }

  .compact .color-trigger {
    height: var(--touch-target);
    min-height: var(--touch-target);
  }

  .inline .color-trigger,
  .inline .color-save {
    width: var(--space-10);
    height: var(--space-10);
    min-height: var(--space-10);
  }

  .inline .color-preview,
  .inline .quick-dot {
    width: var(--space-10);
    height: var(--space-10);
    border-radius: var(--radius-md);
  }

  .color-save {
    width: var(--touch-target);
  }

  .palette-row {
    grid-template-columns: 1fr;
  }

  .palette-stage {
    justify-self: center;
  }

  .modal-actions {
    display: grid;
    grid-template-columns: 1fr;
  }
}
</style>
