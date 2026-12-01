<template>
  <main class="promo-motion" :key="runId">
    <div class="video-shell">
      <div class="video-frame" :class="{ 'is-playing': isPlaying }">
        <div class="grain" aria-hidden="true" />

        <header class="brand">
          <span class="brand-mark" aria-hidden="true"><span /></span>
          <span>CORE OF LIFE</span>
        </header>

        <section v-if="activeScene === 0" class="scene scene--hero" aria-label="Начало дня">
          <p class="kicker">НОВЫЙ ДЕНЬ</p>
          <h1>Собери<br />свою жизнь</h1>
          <div class="orbit" aria-hidden="true">
            <span class="orbit-ring orbit-ring--one" />
            <span class="orbit-ring orbit-ring--two" />
            <span class="orbit-core">01</span>
          </div>
          <p class="voice-caption">День несётся вперёд.</p>
        </section>

        <section v-if="activeScene === 1" class="scene scene--tasks" aria-label="Задачи">
          <p class="kicker">ЯСНОСТЬ</p>
          <h1>Сначала<br />важное</h1>
          <div class="task-stack" aria-hidden="true">
            <article class="task-card task-card--done">
              <span class="task-check">✓</span>
              <span>План на утро</span>
              <small>Завершено</small>
            </article>
            <article class="task-card task-card--active">
              <span class="task-check" />
              <span>Главная задача</span>
              <small>Сегодня</small>
            </article>
            <article class="task-card">
              <span class="task-check" />
              <span>Подготовить отчёт</span>
              <small>После фокуса</small>
            </article>
          </div>
          <p class="voice-caption">Одна система для всех ваших дел.</p>
        </section>

        <section v-if="activeScene === 2" class="scene scene--growth" aria-label="Привычки">
          <p class="kicker">ПОСТОЯНСТВО</p>
          <h1>Ритм,<br />который растёт</h1>
          <div class="growth-card" aria-hidden="true">
            <div class="ring">
              <span>12</span>
              <small>дней</small>
            </div>
            <div class="week">
              <span v-for="day in ['П', 'В', 'С', 'Ч', 'П']" :key="day">{{ day }}</span>
            </div>
          </div>
          <p class="voice-caption">Превратите усилия в привычку.</p>
        </section>

        <section v-if="activeScene === 3" class="scene scene--focus" aria-label="Фокус">
          <p class="kicker">ФОКУС-СЕССИЯ</p>
          <h1>Уберите шум.<br />Начните здесь.</h1>
          <div class="focus-card" aria-hidden="true">
            <span class="focus-dot" />
            <strong>25:00</strong>
            <small>Глубокая работа</small>
          </div>
          <p class="voice-caption">Оставайтесь в моменте.</p>
        </section>

        <section v-if="activeScene === 4" class="scene scene--cta" aria-label="Призыв к действию">
          <p class="kicker">CORE OF LIFE</p>
          <h1>Управляйте<br />своим движением</h1>
          <div class="cta-pulse" aria-hidden="true">
            <span />
            <strong>Начать</strong>
          </div>
          <p class="voice-caption">Начните свой день осознанно.</p>
        </section>

        <footer class="timeline" aria-hidden="true">
          <span class="timeline-fill" :style="{ width: `${progress}%` }" />
        </footer>
      </div>
    </div>

    <aside class="promo-controls" aria-label="Управление демонстрацией">
      <p>Вертикальное видео · 9:16 · озвучка RU</p>
      <button type="button" class="play-button" :aria-label="isPlaying ? 'Перезапустить видео' : 'Запустить видео'" @click="play">
        {{ isPlaying ? 'Перезапустить' : 'Запустить' }}
      </button>
    </aside>
  </main>
</template>

  <style scoped lang="scss">
  .promo-motion {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    gap: var(--space-4);
    padding: var(--space-4);
    background: var(--color-bg);
  }

  .video-shell {
    width: min(22.5rem, calc(100vw - var(--space-8)));
    max-height: calc(100dvh - 8rem);
    aspect-ratio: 9 / 16;
  }

  .video-frame {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    isolation: isolate;
    background:
      radial-gradient(circle at 76% 22%, color-mix(in srgb, var(--color-accent) 9%, transparent), transparent 28%),
      var(--color-bg);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    color: var(--color-text-primary);
  }

  .grain {
    position: absolute;
    inset: 0;
    z-index: 2;
    opacity: 0.04;
    background-image:
      repeating-linear-gradient(37deg, transparent 0, transparent 4px, var(--color-text-primary) 5px, transparent 6px);
    pointer-events: none;
  }

  .brand {
    position: absolute;
    top: var(--space-4);
    left: var(--space-4);
    z-index: 10;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-2xs);
    font-weight: var(--weight-semibold);
    letter-spacing: 0.12em;
  }

  .brand-mark {
    width: 1.25rem;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border: var(--ui-border);
    border-radius: var(--radius-full);
  }

  .brand-mark span {
    width: 0.375rem;
    aspect-ratio: 1;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    box-shadow: 0 0 1.25rem var(--color-accent);
  }

  .scene {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: var(--space-8);
    animation: scene-enter var(--transition-emphasized);
  }

  .kicker {
    margin: 0 0 var(--space-3);
    color: var(--color-text-secondary);
    font-size: var(--text-2xs);
    font-weight: var(--weight-semibold);
    letter-spacing: 0.12em;
  }

  .scene h1 {
    position: relative;
    z-index: 4;
    margin: 0;
    max-width: 11ch;
    font-size: clamp(2rem, 10vw, 3.25rem);
    line-height: var(--leading-tight);
    letter-spacing: -0.045em;
    text-wrap: balance;
  }

  .voice-caption {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-8);
    left: var(--space-4);
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    text-align: center;
    letter-spacing: 0.02em;
    animation: caption-enter var(--transition-standard) 180ms both;
  }

  .orbit {
    position: absolute;
    right: -2.5rem;
    bottom: 7.5rem;
    width: 14rem;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
  }

  .orbit-ring,
  .orbit-core {
    position: absolute;
    border-radius: var(--radius-full);
  }

  .orbit-ring {
    inset: 0;
    border: var(--ui-border);
    animation: orbit-turn 5s linear infinite;
  }

  .orbit-ring--two {
    inset: 2.25rem;
    border-style: dashed;
    animation-direction: reverse;
    animation-duration: 4s;
  }

  .orbit-core {
    width: 5.25rem;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    background: var(--color-accent);
    color: var(--color-text-inverse);
    font-size: var(--text-xl);
    font-weight: var(--weight-bold);
    box-shadow: 0 0 4rem color-mix(in srgb, var(--color-accent) 22%, transparent);
    animation: core-breathe 2.4s var(--ease-emphasized) infinite;
  }

  .task-stack {
    position: absolute;
    right: var(--space-4);
    bottom: 9.5rem;
    left: var(--space-4);
    display: grid;
    gap: var(--space-2);
  }

  .task-card {
    min-height: 3.75rem;
    display: grid;
    grid-template-columns: 1.25rem 1fr auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--glass-surface-strong);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    backdrop-filter: var(--glass-filter);
    font-size: var(--text-xs);
    animation: card-enter var(--transition-emphasized) both;
  }

  .task-card:nth-child(2) {
    animation-delay: 140ms;
    border-color: var(--color-accent);
  }

  .task-card:nth-child(3) {
    animation-delay: 280ms;
  }

  .task-card small {
    color: var(--color-text-muted);
    font-size: var(--text-2xs);
  }

  .task-check {
    width: 1.25rem;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border: var(--ui-border);
    border-radius: var(--radius-full);
    color: var(--color-text-inverse);
  }

  .task-card--done {
    opacity: 0.52;
  }

  .task-card--done .task-check {
    background: var(--color-success);
    border-color: var(--color-success);
  }

  .growth-card {
    position: absolute;
    right: var(--space-4);
    bottom: 10.5rem;
    left: var(--space-4);
    min-height: 10rem;
    display: grid;
    place-items: center;
    background: var(--glass-surface);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    backdrop-filter: var(--glass-filter);
    animation: card-enter var(--transition-emphasized) 100ms both;
  }

  .ring {
    width: 7.25rem;
    aspect-ratio: 1;
    display: grid;
    place-content: center;
    text-align: center;
    border: var(--space-1) solid var(--color-accent);
    border-right-color: var(--color-border);
    border-radius: var(--radius-full);
    animation: ring-fill 1.2s var(--ease-emphasized) both;
  }

  .ring span {
    font-size: var(--text-2xl);
    font-weight: var(--weight-bold);
    line-height: var(--leading-none);
  }

  .ring small {
    margin-top: var(--space-1);
    color: var(--color-text-secondary);
    font-size: var(--text-2xs);
  }

  .week {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-3);
    left: var(--space-4);
    display: flex;
    justify-content: space-between;
    color: var(--color-text-muted);
    font-size: var(--text-2xs);
  }

  .focus-card {
    position: absolute;
    right: var(--space-4);
    bottom: 10.5rem;
    left: var(--space-4);
    min-height: 11.5rem;
    display: grid;
    place-content: center;
    text-align: center;
    background:
      radial-gradient(circle, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent 58%),
      var(--glass-surface);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    backdrop-filter: var(--glass-filter);
    animation: card-enter var(--transition-emphasized) both;
  }

  .focus-dot {
    width: 0.625rem;
    aspect-ratio: 1;
    margin: 0 auto var(--space-3);
    border-radius: var(--radius-full);
    background: var(--color-success);
    box-shadow: 0 0 1.25rem var(--color-success);
    animation: core-breathe 1.8s var(--ease-emphasized) infinite;
  }

  .focus-card strong {
    font-size: clamp(2.5rem, 13vw, 4rem);
    line-height: var(--leading-none);
    font-variant-numeric: tabular-nums;
  }

  .focus-card small {
    margin-top: var(--space-2);
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }

  .scene--cta {
    justify-content: flex-start;
    padding-top: 32%;
  }

  .cta-pulse {
    position: absolute;
    right: 0;
    bottom: 9.5rem;
    left: 0;
    height: 8.5rem;
    display: grid;
    place-items: center;
  }

  .cta-pulse span {
    position: absolute;
    width: 7.5rem;
    aspect-ratio: 1;
    border: var(--ui-border);
    border-radius: var(--radius-full);
    animation: cta-ring 2s var(--ease-emphasized) infinite;
  }

  .cta-pulse strong {
    position: relative;
    z-index: 2;
    min-width: 7.5rem;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-full);
    background: var(--color-accent);
    color: var(--color-text-inverse);
    text-align: center;
    font-size: var(--text-sm);
    animation: cta-enter var(--transition-emphasized) 240ms both;
  }

  .timeline {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-4);
    left: var(--space-4);
    z-index: 12;
    height: 0.125rem;
    overflow: hidden;
    background: var(--color-border);
    border-radius: var(--radius-full);
  }

  .timeline-fill {
    display: block;
    height: 100%;
    background: var(--color-accent);
    transition: width 100ms linear;
  }

  .promo-controls {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: min(22.5rem, calc(100vw - var(--space-8)));
  }

  .promo-controls p {
    flex: 1;
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }

  .play-button {
    min-height: var(--control-height-md);
    padding: 0 var(--space-4);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: var(--glass-surface);
    color: var(--color-text-primary);
    cursor: pointer;
  }

  .play-button:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  .play-button:active {
    transform: scale(0.98);
  }

  @keyframes scene-enter {
    from {
      opacity: 0;
      transform: translateY(var(--space-3));
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes caption-enter {
    from {
      opacity: 0;
      transform: translateY(var(--space-1));
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes card-enter {
    from {
      opacity: 0;
      transform: translateX(var(--space-4)) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateX(0) scale(1);
    }
  }

  @keyframes orbit-turn {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes core-breathe {
    0%, 100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.05);
    }
  }

  @keyframes ring-fill {
    from {
      transform: scale(0.82) rotate(-45deg);
    }
    to {
      transform: scale(1) rotate(0);
    }
  }

  @keyframes cta-ring {
    0% {
      opacity: 0.7;
      transform: scale(0.72);
    }
    100% {
      opacity: 0;
      transform: scale(1.45);
    }
  }

  @keyframes cta-enter {
    from {
      opacity: 0;
      transform: scale(0.92);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .orbit-ring,
    .orbit-core,
    .ring,
    .focus-dot,
    .cta-pulse span,
    .scene,
    .task-card,
    .growth-card,
    .focus-card,
    .voice-caption {
      animation: none;
    }
  }
  </style>

<script setup lang="ts">
useSeoMeta({
  title: 'Core of Life — motion promo',
  robots: 'noindex, nofollow',
})

type Scene = {
  voice: string
  duration: number
}

const scenes: Scene[] = [
  { voice: 'День несётся вперёд.', duration: 4000 },
  { voice: 'Одна система для всех ваших дел.', duration: 4200 },
  { voice: 'Превратите усилия в привычку.', duration: 4000 },
  { voice: 'Оставайтесь в моменте.', duration: 3800 },
  { voice: 'Начните свой день осознанно.', duration: 4200 },
]

const runId = ref(0)
const activeScene = ref(0)
const isPlaying = ref(false)
const elapsed = ref(0)
let frameId = 0
let startedAt = 0
let timers: number[] = []

const totalDuration = scenes.reduce((sum, scene) => sum + scene.duration, 0)
const progress = computed(() => Math.min(100, (elapsed.value / totalDuration) * 100))

function stopSpeech() {
  timers.forEach(window.clearTimeout)
  timers = []
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}

function speakScenes() {
  let start = 0
  scenes.forEach((scene) => {
    const timer = window.setTimeout(() => {
      if (!('speechSynthesis' in window)) return
      const utterance = new SpeechSynthesisUtterance(scene.voice)
      utterance.lang = 'ru-RU'
      utterance.rate = 0.94
      const russianVoice = window.speechSynthesis
        .getVoices()
        .find((voice) => voice.lang.toLowerCase().startsWith('ru'))
      if (russianVoice) utterance.voice = russianVoice
      window.speechSynthesis.speak(utterance)
    }, start)
    timers.push(timer)
    start += scene.duration
  })
}

function tick(now: number) {
  elapsed.value = now - startedAt
  let sceneStart = 0
  for (let index = 0; index < scenes.length; index += 1) {
    if (elapsed.value < sceneStart + scenes[index].duration) {
      if (activeScene.value !== index) activeScene.value = index
      break
    }
    sceneStart += scenes[index].duration
  }
  if (elapsed.value < totalDuration) {
    frameId = window.requestAnimationFrame(tick)
  } else {
    elapsed.value = totalDuration
    isPlaying.value = false
  }
}

function play() {
  window.cancelAnimationFrame(frameId)
  stopSpeech()
  runId.value += 1
  activeScene.value = 0
  elapsed.value = 0
  isPlaying.value = true
  startedAt = performance.now()
  speakScenes()
  frameId = window.requestAnimationFrame(tick)
}

onBeforeUnmount(() => {
  window.cancelAnimationFrame(frameId)
  stopSpeech()
})
</script>
