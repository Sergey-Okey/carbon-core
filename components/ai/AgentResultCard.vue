<template>
  <div class="agent-result-card">
    <div class="agent-result-card__surface">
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
  </div>
</template>

<script setup lang="ts">
// Карточка результата: главный визуальный узел треда. Герой — сумма всех
// объектов dot-matrix'ом, ниже — разбивка по типам. Числа приходят из панели
// посчитанными по реальным ссылкам; здесь только отображение.
defineProps<{
  total: number
  totalWord: string
  parts: Array<{ key: string; count: number; word: string }>
}>()
</script>

<style scoped lang="scss">
.agent-result-card {
  // Лестница радиусов: оболочка radius-lg → вложенный радиус публикует
  // nest-shell, поверхность карточки идёт через nest-item.
  @include nest-shell(var(--radius-lg), var(--space-3));

  box-shadow: var(--shadow-sm);
}

.agent-result-card__surface {
  @include nest-item;
  @include glass;

  --glass-filter: blur(12px) saturate(1.25);

  display: grid;
  gap: 1px;
  padding: var(--space-3);
  background: color-mix(in srgb, var(--color-surface-2) 52%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-text-primary) 13%, transparent);
}

.agent-result-card__lead {
  margin: 0;

  // Лид-строка карточки: голый secondary на двух слоях стекла — 4.32:1 в
  // шторке (замер #58). Инк тот же, что у подписи и слова-единицы.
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
  --dot-lit: var(--color-text-primary);

  font-size: var(--text-2xl);
  line-height: var(--leading-none);
}

.agent-result-card__unit {
  // Единица измерения рядом с dot-matrix цифрой: secondary на шторке давал
  // 4.43:1 (замер #58); цифра остаётся ярче (lit = primary, 8.0–12.9:1).
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
  line-height: var(--caption-leading);
}

.agent-result-card__caption {
  margin: 0;

  // Подпись поверх двух слоёв стекла: --color-text-muted в тёмной теме —
  // 2.90:1 на десктопе и 2.57–2.70:1 в шторке. Инк поднимаем миксом двух
  // существующих токенов (70 % secondary + 30 % primary): 5.9:1 в худшем
  // замеренном просвете, в светлой теме контраст только растёт.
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
  --dot-lit: var(--color-text-primary);

  font-size: var(--text-lg);
  line-height: var(--leading-none);
}

// Слово-подпись у счётчика части: тот же мутный инк, что и у caption
// (2.87:1 / 2.77:1 в шторке), и тот же подъём миксом токенов.
.agent-result-card__part-word {
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

// Разделитель счётчиков — граница, не цвет: только существующий токен.
.agent-result-card__sep {
  flex: 0 0 auto;
  inline-size: 1px;
  block-size: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--color-border);
  transform: translateY(calc(var(--space-1) / 2));
}

@include mobile {
  // На шторке герой крупнее: экран-компонент читается с расстояния руки.
  .agent-result-card__digits {
    font-size: var(--heading-display);
  }
}
</style>
