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
// Карточка результата по референсу: нейтральная — на тёмной поверхности,
// последняя (accent) — индиго-градиент со светлой кромкой. Второго холста нет.
.agent-result-card {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3);
  overflow: hidden;
  border: 1px solid var(--agent-line);
  border-radius: calc(var(--radius-lg) - var(--space-2));
  background: var(--agent-surface-2);
}

.agent-result-card.is-accent {
  color: var(--agent-on-hero);
  border-color: color-mix(in srgb, var(--agent-on-hero) 14%, transparent);
  background: linear-gradient(
    180deg,
    var(--agent-indigo-top),
    var(--agent-indigo-mid) 55%,
    var(--agent-indigo-low)
  );
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--agent-on-hero) 16%, transparent),
    inset 0 -1px 0 color-mix(in srgb, var(--agent-canvas) 60%, transparent);
}

.agent-result-card__lead {
  margin: 0;
  color: var(--agent-ink-dim);
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  line-height: var(--caption-leading);
}

.agent-result-card.is-accent .agent-result-card__lead,
.agent-result-card.is-accent .agent-result-card__unit,
.agent-result-card.is-accent .agent-result-card__caption,
.agent-result-card.is-accent .agent-result-card__part-word {
  color: var(--agent-on-hero-dim);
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
  color: var(--agent-ink-dim);
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  line-height: var(--caption-leading);
}

.agent-result-card__caption {
  margin: 0;
  color: var(--agent-ink-faint);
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

.agent-result-card__part-word {
  color: var(--agent-ink-dim);
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.agent-result-card__sep {
  flex: 0 0 auto;
  inline-size: 1px;
  block-size: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--agent-line);
  transform: translateY(calc(var(--space-1) / 2));
}

@media (prefers-reduced-motion: reduce) {
  .agent-result-card {
    transition: none;
  }
}
</style>
