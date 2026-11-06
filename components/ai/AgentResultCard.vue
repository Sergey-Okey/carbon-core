<template>
  <div class="agent-result-card" :class="{ 'is-accent': accent }">
    <p class="agent-result-card__lead">Готово:</p>
    <p class="agent-result-card__hero">
      <AppDotNumber
        class="agent-result-card__digits"
        :value="String(total)"
        :label="`${total} ${totalWord}`"
      />
      <span class="agent-result-card__unit">{{ totalWord }}</span>
    </p>
    <p class="agent-result-card__caption">изменено на доске</p>
    <p v-if="parts.length" class="agent-result-card__parts">
      <span v-for="(part, index) in parts" :key="part.key" class="agent-result-card__part">
        <AppDotNumber
          class="agent-result-card__part-digits"
          :value="String(part.count)"
          :label="`${part.count} ${part.word}`"
        />
        <span class="agent-result-card__part-word">{{ part.word }}</span>
        <span
          v-if="index < parts.length - 1"
          class="agent-result-card__sep"
          aria-hidden="true"
        />
      </span>
    </p>
  </div>
</template>

<script setup lang="ts">
// Карточка результата: главный визуальный узел треда. Герой — сумма всех
// объектов dot-matrix'ом, ниже — разбивка по типам. Числа приходят из панели
// посчитанными по реальным ссылкам; здесь только отображение.
// accent — только у последней карточки: акцентная поверхность плотнее, кромка
// собрана слоистыми inset-тенями. Второй WebGL-холст сюда не ставится.
defineProps<{
  total: number
  totalWord: string
  parts: Array<{ key: string; count: number; word: string }>
  accent?: boolean
}>()</script>

<style scoped lang="scss">
.agent-result-card {
  // Карточка результата — плоскость на существующих токенах (вид снимка
  // 06.10): лежит внутри пузыря-«nest-shell», вложенный радиус получает
  // через nest-item, отдельная оболочка-плоскость не нужна.
  @include nest-item;

  position: relative;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  background: var(--color-surface-1);
}

// Акцентная карточка — только последняя в ленте. Плотнее остальных, кромка
// собрана слоистыми inset-тенями по гайду: верхний свет, нижняя тень, тонкий
// контур. Второго холста здесь нет — волна живёт только в hero.
.agent-result-card.is-accent {
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-3));
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 32%, transparent),
    inset 0 1px 0 color-mix(in srgb, var(--color-text-primary) 32%, transparent),
    inset 0 -1px 0 color-mix(in srgb, var(--color-bg) 70%, transparent),
    inset 0 0 var(--space-6) color-mix(in srgb, var(--color-accent) 18%, transparent);

  // На плотной акцентной поверхности вторичный инк 70/30 давал 3.62:1
  // в тёмной теме. Ведём строки ближе к primary: 70 % primary + 30 % secondary.
  .agent-result-card__lead,
  .agent-result-card__unit,
  .agent-result-card__caption,
  .agent-result-card__part-word {
    color: color-mix(in srgb, var(--color-text-primary) 70%, var(--color-text-secondary));
  }
}

.agent-result-card__lead {
  margin: 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  line-height: var(--caption-leading);
}

.agent-result-card__hero {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0;
}

.agent-result-card__digits {
  font-size: var(--text-2xl);
  line-height: var(--leading-none);
}

.agent-result-card__unit {
  // Единица измерения рядом с dot-matrix цифрой: цифра ярче (лит-точки по
  // умолчанию), подпись — вторичная ступень.
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  line-height: var(--caption-leading);
}

.agent-result-card__caption {
  margin: 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-result-card__parts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
}

.agent-result-card__part {
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-1);
}

.agent-result-card__part-digits {
  font-size: var(--text-lg);
  line-height: var(--leading-none);
}

// Слово-подпись у счётчика части — вторичная ступень.
.agent-result-card__part-word {
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

// Разделитель счётчиков — граница токена, не новый цвет.
.agent-result-card__sep {
  flex: 0 0 auto;
  inline-size: 1px;
  block-size: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--ui-border-color);
  transform: translateY(calc(var(--space-1) / 2));
}
</style>

<style lang="scss">
// Светлая тема: кромка акцентной карточки читается только тёмным инк-миксом.
// Не-scoped блок — тот же обход scoped-сборки, что у холста волны.
html.light-theme .agent-result-card.is-accent {
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-1));
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 22%, transparent),
    inset 0 1px 0 color-mix(in srgb, var(--color-text-primary) 28%, transparent),
    inset 0 -1px 0 color-mix(in srgb, var(--color-text-primary) 12%, transparent),
    inset 0 0 var(--space-6) color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}
</style>
