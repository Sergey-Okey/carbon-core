<template>
  <div ref="threadEl" class="agent-thread" role="log" aria-live="polite" aria-relevant="additions">
    <!-- Компактная вводная: заголовок и одна строка-пояснение. -->
    <div v-if="showEmpty" class="agent-empty">
      <div class="agent-empty__surface">
        <h4>Опиши цель — соберу план</h4>
        <p>Ветки, этапы, задачи и привычки появятся на доске, ссылки — в чате</p>
      </div>
    </div>

    <div v-for="row in rows" :key="row.id" class="agent-row" :class="row.role">
      <div class="agent-bubble" :aria-busy="row.streaming ? true : undefined">
        <div class="agent-bubble__surface">
          <p v-if="row.text" class="agent-text">{{ row.text }}</p>

          <!-- Уточняющий вопрос: текст вопроса + 1–3 настоящие кнопки-варианта.
          Выбор отправляется сразу, без подтверждения. -->
          <template v-if="!row.streaming">
            <template v-if="row.question">
              <p :id="`agent-question-${row.id}`" class="agent-question">Уточню: {{ row.question }}</p>
              <div class="agent-options" role="group" :aria-labelledby="`agent-question-${row.id}`">
                <button
                  v-for="option in row.options"
                  :key="option"
                  type="button"
                  class="agent-option"
                  :disabled="busy"
                  @click="emit('option', option)"
                >
                  {{ option }}
                </button>
              </div>
            </template>

            <!-- Итог правок: карточка результата с dot-matrix героем. -->
            <template v-else-if="row.result">
              <template v-if="row.result.edited">
                <AgentResultCard
                  v-if="row.result.total > 0"
                  :total="row.result.total"
                  :total-word="row.result.totalWord"
                  :parts="row.result.parts"
                />
                <p v-else class="agent-note">
                  <span class="agent-note__lead">Готово:</span> изменения применены
                </p>
              </template>
              <p v-else class="agent-note">Только ответ — доску не трогал</p>
            </template>

            <!-- Ссылки — кнопками под карточкой; ни одна ссылка не теряется. -->
            <div v-if="row.links?.length" class="agent-links">
              <p class="agent-links__hint">Нажми — открою на доске</p>
              <div class="agent-links__row">
                <button
                  v-for="link in row.links"
                  :key="`${link.kind}-${link.id}`"
                  type="button"
                  class="agent-link"
                  :aria-label="link.ariaLabel"
                  @click="emit('open-link', link)"
                >
                  <span class="agent-link-kind" aria-hidden="true">{{ link.kindLabel }}</span>
                  <span class="agent-link-name">{{ link.label }}</span>
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>

    <div v-if="liveRequest" class="agent-row user">
      <div class="agent-bubble">
        <div class="agent-bubble__surface">
          <p class="agent-text">{{ liveRequest }}</p>
        </div>
      </div>
    </div>

    <!-- Пилюля ожидания: второй (и последний) носитель статуса. Первый —
    строка в шапке. Больше нигде состояние не дублируется. -->
    <div v-if="typing" class="agent-row assistant">
      <div class="agent-bubble is-waiting" role="status" aria-busy="true">
        <div class="agent-bubble__surface">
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
    </div>

    <!-- Ошибка: кромка слева, не заливка; повтор — рядом. -->
    <div v-if="liveError && !typing" class="agent-row assistant">
      <div class="agent-bubble failed">
        <div class="agent-bubble__surface">
          <p class="agent-text">{{ liveError }}</p>
          <div v-if="canRetry" class="agent-error-actions">
            <AppButton type="button" variant="secondary" size="sm" :disabled="busy" @click="emit('retry')">Ещё раз</AppButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AiEntityRef } from '~/types/ai.types'

// Лента переписки: role="log" с polite-озвучкой только добавлений. Прокрутка
// живёт здесь — тред знает, есть ли сообщения, и не тянет вниз пустоту.
type AgentThreadRow = {
  id: string
  role: 'user' | 'assistant'
  text: string
  streaming?: boolean
  question?: string
  options?: string[]
  result?: {
    edited: boolean
    total: number
    totalWord: string
    parts: Array<{ key: string; count: number; word: string }>
  } | null
  links?: Array<AiEntityRef & { kindLabel: string; ariaLabel: string }>
}

const props = defineProps<{
  rows: AgentThreadRow[]
  showEmpty: boolean
  liveRequest: string
  typing: boolean
  waitingNote: string
  liveError: string
  canRetry: boolean
  busy: boolean
}>()

const emit = defineEmits<{
  (e: 'option', option: string): void
  (e: 'open-link', link: AiEntityRef): void
  (e: 'retry'): void
}>()

const threadEl = ref<HTMLElement | null>(null)

function scrollToEnd() {
  const root = threadEl.value
  if (!root) return
  // Пока в треде нет сообщений, а есть только вводная карточка, прокрутка
  // к низу съедала бы заголовок: держим ленту сверху.
  const hasMessages =
    props.rows.length > 0 ||
    Boolean(props.liveRequest) ||
    props.typing ||
    Boolean(props.liveError)
  root.scrollTop = hasMessages ? root.scrollHeight : 0
}

watch(
  () => [props.rows, props.liveRequest, props.typing, props.liveError],
  () => {
    nextTick(scrollToEnd)
  }
)

onMounted(() => {
  nextTick(scrollToEnd)
})
</script>

<style scoped lang="scss">
.agent-thread {
  // Третий блок визуально (порядок задаёт панель через flex order).
  position: relative;
  z-index: 1;
  order: 3;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--panel-gap);

  // Карточки не сжимаются, когда лента переполнена: иначе flex урезает
  // вводную карточку до полоски вместо прокрутки.
  > * {
    flex: 0 0 auto;
  }
  min-height: 0;
  padding: var(--space-1) var(--panel-padding) var(--space-3);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  mask-image: linear-gradient(to bottom, transparent, black var(--space-2), black calc(100% - var(--space-6)), transparent);
}

.agent-empty {
  @include nest-shell(var(--radius-lg), var(--space-4));
}

.agent-empty__surface {
  @include nest-item;

  border: 1px solid color-mix(in srgb, var(--color-accent) 26%, var(--ui-border-color));
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--color-accent) 24%, transparent) 0%,
      color-mix(in srgb, var(--color-accent) 8%, transparent) 52%, transparent 100%),
    color-mix(in srgb, var(--color-surface-2) 60%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-accent) 24%, transparent);
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  overflow: hidden;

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
  // Лестница радиусов: пузырь — nest-shell(radius-md, space-2), вложенные
  // чипы и карточки получают вложенный радиус через nest-item.
  @include nest-shell(var(--radius-md), var(--space-2));

  position: relative;
  max-width: 100%;
  min-width: 0;
}

.agent-bubble__surface {
  @include nest-item;

  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-1) 55%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-text-primary) 13%, transparent);
}

.agent-row.user .agent-bubble__surface {
  background: var(--color-surface-2);
  border-color: color-mix(in srgb, var(--color-border) 70%, transparent);
}

// Ошибка — кромка слева цветом ошибки, не заливка пузыря.
.agent-bubble.failed .agent-bubble__surface {
  border-inline-start: 1px solid var(--color-error);
}

.agent-bubble.is-waiting .agent-bubble__surface {
  background: color-mix(in srgb, var(--color-surface-2) 36%, transparent);
}

.agent-text {
  margin: 0;
  color: var(--color-text-primary);

  @include body-text;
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

  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--color-accent) 55%, transparent);
    background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

// Строка без карточки: доска не тронута, объектов ноль.
// Мутный инк на стекле пузыря — 2.90–3.00:1 (замер #58), поэтому строка
// переезжает на --color-text-secondary: 4.75–4.91:1 иерархии не ломает,
// у лид-фразы тот же цвет и средний вес.
.agent-note {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-note__lead {
  color: var(--color-text-secondary);
  font-weight: var(--weight-medium);
}

// Ссылки на объекты доски: кнопками под карточкой, с подписью-подсказкой.
// Подсказка была мутной на стекле пузыря — 2.90:1 (замер #58); инк тот же,
// что у строки статуса и подписей карточки: 70 % secondary + 30 % primary.
.agent-links {
  margin-top: var(--space-2);
}

.agent-links__hint {
  margin: 0 0 var(--space-1);
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-links__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.agent-link {
  @include nest-item;

  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  max-width: 100%;
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-3) 55%, transparent);
  color: var(--color-text-primary);
  font: inherit;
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
  @include caption-text;

  flex: 0 0 auto;

  // Род объекта на пилюле: мутный инк на подложке surface-3 — 2.70–2.74:1
  // (замер #58). Поднимаем тем же миксом токенов, что и остальной вторичный
  // текст панели; имя объекта остаётся primary (10.5–10.8:1).
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.agent-link-name {
  @include text-ellipsis;
}

// Ожидание: три точки в акценте.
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

@include mobile {
  // На пальце варианты ответа и ссылки — полноценные цели касания.
  .agent-option,
  .agent-link {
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

@media (prefers-reduced-motion: reduce) {
  .agent-typing i {
    animation: none;
  }

  .agent-option,
  .agent-link {
    transition: none;
  }
}
</style>
