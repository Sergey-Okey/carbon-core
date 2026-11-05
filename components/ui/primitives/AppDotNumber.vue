<template>
  <span class="app-dot-number" role="img" :aria-label="spoken">
    <svg
      class="app-dot-number__grid"
      aria-hidden="true"
      :viewBox="`0 0 ${grid.width} ${grid.height}`"
      focusable="false"
    >
      <circle
        v-for="dot in grid.dots"
        :key="dot.key"
        class="app-dot-number__dot"
        :class="{ 'is-lit': dot.lit }"
        :cx="dot.cx"
        :cy="dot.cy"
        :r="0.42"
      />
    </svg>
  </span>
</template>

<script setup lang="ts">
// Пиксельная матрица 5×7: цифры, «.» и «%» собираются из светящихся точек.
// Значение для скринридера — честная строка в aria-label корня; сама сетка
// aria-hidden. Никаких шрифтов, canvas и внешних ассетов: только SVG-кружки.
// Цвета — существующие токены: lit переопределяется локальной переменной
// компонента (--dot-lit), вызывающая сторона ставит var(--color-accent).
const GLYPH_WIDTH = 5
const GLYPH_HEIGHT = 7
const GLYPH_ADVANCE = GLYPH_WIDTH + 1

const FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
}

const props = withDefaults(
  defineProps<{
    value: string | number
    label?: string
  }>(),
  {
    label: '',
  }
)

const spoken = computed(() => props.label || String(props.value))

const cells = computed(() => {
  const chars = String(props.value)
    .split('')
    .filter((char) => char === ' ' || FONT[char])
  const dots: Array<{ key: string; cx: number; cy: number; lit: boolean }> = []
  chars.forEach((char, index) => {
    if (char === ' ') return
    const glyph = FONT[char]
    if (!glyph) return
    glyph.forEach((row, y) => {
      row.split('').forEach((bit, x) => {
        dots.push({
          key: `${index}-${x}-${y}`,
          cx: index * GLYPH_ADVANCE + x + 0.5,
          cy: y + 0.5,
          lit: bit === '1',
        })
      })
    })
  })
  return dots
})

const grid = computed(() => {
  const chars = String(props.value)
    .split('')
    .filter((char) => char === ' ' || FONT[char])
  return {
    width: Math.max(chars.length * GLYPH_ADVANCE - 1, GLYPH_WIDTH),
    height: GLYPH_HEIGHT,
    dots: cells.value,
  }
})
</script>

<style scoped lang="scss">
.app-dot-number {
  display: inline-block;
  // Масштаб — от контекста: высота сетки равна 1em текущего шрифта,
  // ширина следует за viewBox через внутреннее соотношение SVG.
  line-height: 0;
  vertical-align: baseline;
}

.app-dot-number__grid {
  display: block;
  block-size: 1em;
  inline-size: auto;
}

.app-dot-number__dot {
  // Погасшая точка сетки: --color-border на 60 % в прозрачность давал 1.0:1
  // к фону карточки (замер во всех четырёх случаях) — цифру нельзя было
  // отличить от пустой сетки. Плотность поднимаем непрозрачным миксом двух
  // существующих токенов текста: 3.63:1 в тёмной теме и 7.46:1 в светлой
  // (порог 3:1 для нетекстового элемента), при этом lit/unlit различимы
  // (2.75:1 / 1.76:1) и новый hex не появляется.
  fill: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-muted));

  &.is-lit {
    fill: var(--dot-lit, var(--color-text-primary));
  }
}
</style>
