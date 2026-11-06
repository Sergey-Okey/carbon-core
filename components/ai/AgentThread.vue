<template>
  <div ref="threadEl" class="agent-thread" role="log" aria-live="polite" aria-relevant="additions">
    <!-- Вводная снимка 06.10: иконка, заголовок, пояснение и ряд возможностей.
    Чипы быстрых действий живут в ряду панели над композером. -->
    <div v-if="showEmpty" class="agent-empty">
      <div class="agent-empty__icon"><Sparkles :size="22" /></div>
      <h4>Опиши цель — соберу план</h4>
      <p>Ветки, этапы, задачи и привычки появятся на доске, ссылки — в чате</p>
      <div class="agent-capabilities" aria-label="Возможности агента">
        <span><GitBranch :size="14" /> Ветки</span>
        <span><Layers3 :size="14" /> Этапы</span>
        <span><Check :size="14" /> Связи</span>
      </div>
    </div>

    <div v-for="row in rows" :key="row.id" class="agent-row" :class="row.role">
      <div class="agent-bubble" :aria-busy="row.streaming ? true : undefined">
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

          <!-- Итог правок: карточка результата с dot-matrix цифрой. -->
          <template v-else-if="row.result">
            <template v-if="row.result.edited">
              <AgentResultCard
                v-if="row.result.total > 0"
                :total="row.result.total"
                :total-word="row.result.totalWord"
                :parts="row.result.parts"
                :accent="row.id === lastResultId"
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

    <div v-if="liveRequest" class="agent-row user">
      <div class="agent-bubble">
        <p class="agent-text">{{ liveRequest }}</p>
      </div>
    </div>

    <!-- Пилюля ожидания: второй (и последний) носитель статуса. Первый —
    строка в шапке. Больше нигде состояние не дублируется. -->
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

    <!-- Ошибка: пузырь с оттенком цвета ошибки, повтор — рядом. -->
    <div v-if="liveError && !typing" class="agent-row assistant">
      <div class="agent-bubble failed">
        <p class="agent-text">{{ liveError }}</p>
        <div v-if="canRetry" class="agent-error-actions">
          <AppButton type="button" variant="secondary" size="sm" :disabled="busy" @click="emit('retry')">Ещё раз</AppButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Check, GitBranch, Layers3, Sparkles } from 'lucide-vue-next'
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

// Акцент получает только последняя карточка результата: в ленте она главная,
// предыдущие остаются тихими поверхностями.
const lastResultId = computed(() => {
  for (let index = props.rows.length - 1; index >= 0; index -= 1) {
    const result = props.rows[index]?.result
    if (result?.edited && result.total > 0) return props.rows[index].id
  }
  return ''
})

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
// Лента — вид снимка 06.10 (2b496afc): плоскости на существующих токенах,
// пузырь сам является поверхностью (nest-shell публикует вложенный радиус
// чипам и ссылкам внутри пузыря), отдельных плоскостей-оболочек нет.

.agent-thread {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  scrollbar-width: thin;

  // Карточки не сжимаются, когда лента переполнена: иначе flex урезает
  // вводную карточку до полоски вместо прокрутки.
  > * {
    flex: 0 0 auto;
  }
}

.agent-empty {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: auto;
  margin-bottom: auto;
  min-width: 0;

  h4 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    line-height: var(--leading-tight);
  }

  p {
    @include meta-text;

    // secondary из миксина глушим: на стекле панели он 4.16–4.43:1 (замер #58),
    // вторичная ступень здесь — инк-микс.
    color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
    overflow-wrap: break-word;
  }
}

.agent-empty__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-11);
  height: var(--space-11);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-2);
  color: var(--color-accent);
}

.agent-capabilities {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);

  span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--control-height-sm);
    padding: 0 var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
    font-size: var(--text-xs);
  }
}

.agent-row {
  display: flex;
  min-width: 0;

  &.user {
    justify-content: flex-end;
  }

  &.assistant {
    justify-content: flex-start;
  }
}

.agent-bubble {
  // Лестница радиусов: пузырь — nest-shell(radius-lg, space-3), вложенные
  // чипы и карточки получают вложенный радиус через nest-item.
  @include nest-shell(var(--radius-lg), var(--space-3));

  width: fit-content;
  max-width: min(100%, 420px);
  min-width: 0;
  background: var(--color-surface-2);
  color: var(--color-text-primary);

  &.failed {
    background: color-mix(in srgb, var(--color-error) 10%, var(--color-surface-2));
  }
}

.agent-row.user .agent-bubble {
  background: color-mix(in srgb, var(--accent) 16%, var(--color-surface-2));
}

.agent-text {
  margin: 0;
  min-width: 0;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
  text-align: start;
  overflow-wrap: break-word;
  word-break: normal;
  white-space: pre-wrap;

  & + .agent-text {
    margin-top: var(--space-2);
  }
}

// Уточняющий вопрос и варианты ответа.
.agent-question {
  margin: var(--space-2) 0 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.agent-options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

// Вариант ответа — пилюля на surface-1, как чипы быстрых действий: вложенным
// радиусом не привязана к пузырю (пилюля radius-full его не требует).
.agent-option {
  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

// Строка без карточки: доска не тронута, объектов ноль.
.agent-note {
  margin: var(--space-2) 0 0;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-note__lead {
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-weight: var(--weight-medium);
}

// Ссылки на объекты доски: кнопками под карточкой, с подписью-подсказкой.
.agent-links {
  margin-top: var(--space-3);
}

.agent-links__hint {
  margin: 0 0 var(--space-2);
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.agent-links__row {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-2);
  min-width: 0;
}

.agent-link {
  @include nest-item;

  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: var(--space-2) var(--space-3);
  overflow: hidden;
  border: var(--ui-border);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
}

.agent-link-kind {
  flex: 0 0 auto;
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
}

.agent-link-name {
  @include text-ellipsis;

  flex: 1;
  min-width: 0;
}

// Ожидание: три точки в ink пузыря.
.agent-waiting {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font-size: var(--text-xs);
}

.agent-bubble.is-waiting {
  width: fit-content;
}

.agent-typing {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--space-5);

  i {
    display: block;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--color-text-primary);
    animation: agent-typing 1.1s ease-in-out infinite;

    &:nth-child(2) {
      animation-delay: 0.16s;
    }

    &:nth-child(3) {
      animation-delay: 0.32s;
    }
  }
}

.agent-error-actions {
  display: flex;
  margin-top: var(--space-2);
}

@keyframes agent-typing {
  0%,
  80%,
  100% {
    opacity: 0.28;
    transform: translateY(0);
  }

  40% {
    opacity: 1;
    transform: translateY(calc(-1 * var(--space-1)));
  }
}

@include mobile {
  .agent-bubble {
    max-width: 92%;
  }

  // На пальце варианты ответа и ссылки — полноценные цели касания.
  .agent-option,
  .agent-link {
    min-height: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-typing i {
    animation: none;
    opacity: 0.7;
  }

  .agent-option,
  .agent-link {
    transition: none;
  }
}
</style>
