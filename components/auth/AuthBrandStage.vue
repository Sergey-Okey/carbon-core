<template>
  <aside class="brand-stage" :class="{ 'brand-stage--paused': paused }">
    <svg class="brand-stage__grid" aria-hidden="true">
      <defs>
        <pattern :id="gridId" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" :fill="'url(#' + gridId + ')'" />
    </svg>

    <header class="brand-stage__top">
      <span class="brand-stage__mark">COF<span>Board</span></span>
      <span class="brand-stage__eyebrow">Пример доски</span>
    </header>

    <div class="brand-stage__scene" role="img"
      aria-label="Пример доски: Тими превращает цель «Запустить проект» в три связанных этапа с задачами">
      <svg class="brand-stage__edges" viewBox="0 0 600 360" preserveAspectRatio="none" aria-hidden="true">
        <path class="brand-stage__edge brand-stage__edge--agent" pathLength="1" d="M300 75 V123" />
        <path class="brand-stage__edge brand-stage__edge--branches" pathLength="1" d="M300 163 C300 197 102 172 102 212" />
        <path class="brand-stage__edge brand-stage__edge--branches" pathLength="1" d="M300 163 V212" />
        <path class="brand-stage__edge brand-stage__edge--branches" pathLength="1" d="M300 163 C300 197 498 172 498 212" />
      </svg>

      <div class="scene-node scene-node--goal" aria-hidden="true">
        <Target :size="18" />
        <div>
          <span class="scene-node__meta">Цель</span>
          <strong>Запустить проект</strong>
        </div>
      </div>

      <div class="scene-node scene-node--agent" aria-hidden="true">
        <TimiAvatar :size="28" />
        <div>
          <strong>Тими</strong>
          <span class="scene-node__meta">Собирает план</span>
        </div>
      </div>

      <div class="scene-branches" aria-hidden="true">
        <article v-for="stage in stages" :key="stage.name" class="scene-branch" :class="'scene-branch--' + stage.tone">
          <header class="scene-branch__head">
            <component :is="stage.icon" :size="17" />
            <strong>{{ stage.name }}</strong>
          </header>
          <ul class="scene-branch__tasks">
            <li v-for="(task, index) in stage.tasks" :key="task">
              <span class="scene-task-box" :class="{ 'scene-task-box--first': stage.tone === 'plan' && index === 0 }">
                <Check v-if="stage.tone === 'plan' && index === 0" :size="11" />
              </span>
              <span>{{ task }}</span>
            </li>
          </ul>
        </article>
      </div>
    </div>

    <footer class="brand-stage__bottom">
      <p>{{ slogan }}</p>
      <AppButton class="brand-stage__motion" type="button" variant="ghost" icon-only
        :aria-label="motionLabel" :title="motionLabel" @click="paused = !paused">
        <Play v-if="paused" :size="16" aria-hidden="true" />
        <Pause v-else :size="16" aria-hidden="true" />
      </AppButton>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import ListChecks from 'lucide-vue-next/dist/esm/icons/list-checks.js'
import Pause from 'lucide-vue-next/dist/esm/icons/pause.js'
import Play from 'lucide-vue-next/dist/esm/icons/play.js'
import Rocket from 'lucide-vue-next/dist/esm/icons/rocket.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import Wrench from 'lucide-vue-next/dist/esm/icons/wrench.js'

defineProps<{ slogan: string }>()

const gridId = useId()
const paused = ref(false)
const motionLabel = computed(() => paused.value ? 'Продолжить анимацию доски' : 'Приостановить анимацию доски')
const stages = [
  { name: 'План', tone: 'plan', icon: ListChecks, tasks: ['Описать идею', 'Выбрать приоритет'] },
  { name: 'Подготовка', tone: 'build', icon: Wrench, tasks: ['Собрать материалы', 'Сделать прототип'] },
  { name: 'Запуск', tone: 'launch', icon: Rocket, tasks: ['Показать демо', 'Собрать отзывы'] },
]
</script>

<style scoped lang="scss">
.brand-stage {
  --scene-ink: var(--color-text-inverse);
  --scene-muted: color-mix(in srgb, var(--scene-ink) 77%, var(--auth-brand-surface));
  --scene-hairline: color-mix(in srgb, var(--scene-ink) 19%, transparent);
  --scene-card: color-mix(in srgb, var(--scene-ink) 5%, var(--auth-brand-surface));
  --scene-link: color-mix(in srgb, var(--scene-ink) 52%, var(--auth-brand-surface));
  --scene-cycle: 14s;

  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  block-size: 100%;
  min-block-size: 0;
  padding: clamp(var(--space-4), 3vw, var(--space-8));
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--auth-brand-surface);
  color: var(--scene-ink);
}

.brand-stage__grid {
  position: absolute;
  inset: 0;
  z-index: -1;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;

  circle { fill: var(--scene-hairline); }
}

.brand-stage__top,
.brand-stage__bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.brand-stage__mark {
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: var(--heading-display-tracking);
  white-space: nowrap;

  span {
    margin-inline-start: var(--space-1);
    color: var(--scene-muted);
    font-weight: var(--weight-medium);
  }
}

.brand-stage__eyebrow,
.scene-node__meta {
  color: var(--scene-muted);
  font-size: var(--text-xs);
}

.brand-stage__bottom p {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.brand-stage__motion {
  display: none;
  flex: none;
}

.brand-stage__bottom .brand-stage__motion {
  color: var(--scene-ink);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--scene-ink) 9%, transparent);
      color: var(--scene-ink);
    }
  }

  &:focus-visible { outline-color: var(--scene-ink); }
}

.brand-stage__scene {
  position: relative;
  justify-self: center;
  inline-size: min(100%, 48rem);
  aspect-ratio: 5 / 3;
}

.brand-stage__edges {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
  pointer-events: none;
}

.brand-stage__edge {
  fill: none;
  stroke: var(--scene-link);
  stroke-width: 1.5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.scene-node {
  position: absolute;
  inset-inline-start: 50%;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 30%;
  padding: var(--space-2) var(--space-3);
  transform: translate(-50%, -50%);
  border: 1px solid var(--scene-hairline);
  border-radius: var(--radius-md);
  background: var(--scene-card);
  color: var(--scene-ink);

  strong,
  .scene-node__meta { display: block; }

  strong { font-size: var(--text-sm); }

  svg { flex: 0 0 auto; }
}

.scene-node--goal { inset-block-start: 15%; }
.scene-node--agent { inset-block-start: 40%; }

.scene-node--goal,
.scene-node--agent {
  &::after {
    position: absolute;
    inset-inline-start: 50%;
    inset-block-end: 0;
    inline-size: var(--space-2);
    block-size: var(--space-2);
    transform: translate(-50%, 50%);
    border: 1px solid var(--scene-link);
    border-radius: var(--radius-full);
    background: var(--auth-brand-surface);
    content: '';
  }
}

.scene-branches {
  position: absolute;
  inset: 58.9% 2% auto;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3%;
}

.scene-branch {
  --branch-accent: var(--color-glow-soft);
  min-inline-size: 0;
  padding: var(--space-2);
  border: 1px dashed color-mix(in srgb, var(--branch-accent) 72%, var(--scene-ink));
  border-radius: var(--radius-md);
  background: var(--scene-card);
}

.scene-branch--build { --branch-accent: var(--color-warning); }
.scene-branch--launch { --branch-accent: var(--color-success); }

.scene-branch__head {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-block-end: var(--space-2);
  font-size: var(--text-sm);

  svg { flex: 0 0 auto; }
  strong { overflow-wrap: anywhere; }
}

.scene-branch__tasks {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--scene-ink) 6%, transparent);
    color: var(--scene-muted);
    font-size: var(--text-xs);
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
  }
}

.scene-task-box {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  inline-size: var(--space-3);
  block-size: var(--space-3);
  border: 1px solid var(--scene-link);
  border-radius: 25%;

  svg { color: var(--scene-ink); }
}

@media (width > 900px) and (prefers-reduced-motion: no-preference) {
  .brand-stage__motion { display: inline-flex; }
  .brand-stage__edge { stroke-dasharray: 1; }

  .brand-stage__edge--agent { animation: scene-connect-agent var(--scene-cycle) linear infinite; }
  .brand-stage__edge--branches { animation: scene-connect-branches var(--scene-cycle) linear infinite; }
  .scene-node--agent { animation: scene-agent var(--scene-cycle) var(--ease-standard) infinite; }
  .scene-branch { animation: scene-branch var(--scene-cycle) var(--ease-standard) infinite; }
  .scene-branch__tasks { animation: scene-tasks var(--scene-cycle) var(--ease-standard) infinite; }
  .scene-task-box--first svg { animation: scene-check var(--scene-cycle) var(--ease-standard) infinite; }

  .brand-stage--paused :is(.brand-stage__edge, .scene-node--agent, .scene-branch, .scene-branch__tasks, .scene-task-box svg) {
    animation-play-state: paused;
  }
}

@keyframes scene-connect-agent {
  0%, 6%, 100% { opacity: 0; stroke-dashoffset: 1; }
  16%, 92% { opacity: 1; stroke-dashoffset: 0; }
}

@keyframes scene-agent {
  0%, 10%, 100% { opacity: 0; transform: translate(-50%, calc(-50% + var(--space-2))); }
  22%, 91% { opacity: 1; transform: translate(-50%, -50%); }
}

@keyframes scene-connect-branches {
  0%, 23%, 98%, 100% { opacity: 0; stroke-dashoffset: 1; }
  38%, 85% { opacity: 1; stroke-dashoffset: 0; }
}

@keyframes scene-branch {
  0%, 31%, 97%, 100% { opacity: 0; transform: translateY(var(--space-2)); }
  43%, 84% { opacity: 1; transform: translateY(0); }
}

@keyframes scene-tasks {
  0%, 44%, 95%, 100% { opacity: 0; transform: translateY(var(--space-1)); }
  55%, 79% { opacity: 1; transform: translateY(0); }
}

@keyframes scene-check {
  0%, 59%, 94%, 100% { opacity: 0; transform: scale(0.65); }
  66%, 79% { opacity: 1; transform: scale(1); }
}

@media (width > 900px) and (max-height: 640px) {
  .brand-stage__scene { inline-size: min(100%, 105dvh); }
}

@media (max-width: 900px) {
  .brand-stage {
    display: block;
    padding: 0;
    border-radius: 0;
  }

  .brand-stage__grid,
  .brand-stage__top,
  .brand-stage__scene,
  .brand-stage__bottom { display: none; }
}
</style>
