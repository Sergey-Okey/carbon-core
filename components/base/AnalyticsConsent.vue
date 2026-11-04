<template>
  <ClientOnly>
    <div class="consent" :class="`consent--${placement}`">
      <Transition name="consent" @after-leave="dropReserve">
        <section
          v-if="visible"
          ref="panelRef"
          class="consent__panel"
          role="region"
          aria-label="Согласие на использование файлов cookie"
        >
          <div class="consent__copy">
            <h2 class="consent__title">Настройки файлов cookie</h2>
            <!-- Текст диктован владельцем дословно и сходится с кодом:
                 базовые функции держатся на session cookie (pages/privacy.vue),
                 аналитический счётчик поднимается только после «Разрешить».
                 Якорь ссылки совпадает с названием самой страницы
                 (/privacy — «Политика конфиденциальности»). -->
            <p class="consent__text consent__text--full">
              Этот сайт использует cookie-файлы для обеспечения работы базовых функций
              и анализа трафика. Аналитические данные собираются только с вашего согласия.
              Подробности — в
              <NuxtLink class="consent__link" to="/privacy">Политике конфиденциальности</NuxtLink>.
            </p>
            <!-- Мобильная форма сохраняет все три предложения диктовки:
                 смысл сокращать нельзя. Единственное сокращение — якорь
                 ссылки «Политике» вместо «Политике конфиденциальности»:
                 полное имя выталкивает строку и панель выше бюджета
                 высоты над шевронами в пине #flow (e2e
                 onboarding.spec.ts:564). Ссылка остаётся видимной —
                 обещание без доступа к политике быть не может. Раскладку
                 на 390px доводит Пиксель; текст обратно не «чинить». -->
            <p class="consent__text consent__text--short">
              Этот сайт использует cookie-файлы для обеспечения работы базовых функций
              и анализа трафика. Аналитические данные собираются только с вашего согласия.
              Подробности — в
              <NuxtLink class="consent__link" to="/privacy">Политике</NuxtLink>.
            </p>
          </div>
          <div class="consent__actions">
            <AppButton
              class="consent__button consent__button--decline"
              variant="secondary"
              size="md"
              @click="decline"
            >
              Без cookie
            </AppButton>
            <AppButton
              class="consent__button consent__button--accept"
              variant="primary"
              size="md"
              @click="accept"
            >
              Разрешить
            </AppButton>
          </div>
        </section>
      </Transition>
      <!-- Запас под фиксированную панель: он живёт в потоке после футера, чтобы
           на лендинге донатные кнопки и ссылки подвала долистывались выше
           баннера. В приложении запаса нет — там баннер садится над островом. -->
      <div
        v-if="reserve > 0"
        class="consent__reserve"
        :style="{ blockSize: `${reserve}px` }"
        aria-hidden="true"
      />
      <p class="consent__live" role="status" aria-live="polite">{{ liveMessage }}</p>
    </div>
  </ClientOnly>
</template>

<script setup lang="ts">
// placement задаёт одну ручку --consent-bottom: на лендинге баннер садится на
// край дока, в приложении — над островом навигации. Сам баннер position: fixed.
// На лендинге под ним резервируется полоса высотой панели плюс отступ до края
// экрана: донатные кнопки и футер долистываются выше баннера. Полоса меняет
// высоту документа, поэтому страница получает resize и пересчитывает пины.
const props = withDefaults(
  defineProps<{
    placement?: 'app' | 'landing'
  }>(),
  { placement: 'app' }
)

const { analyticsEnabled, consentStatus, acceptConsent, declineConsent } = useAnalytics()

const visible = computed(
  () => analyticsEnabled.value && consentStatus.value === 'pending'
)

const liveMessage = ref('')
const panelRef = ref<HTMLElement | null>(null)
const reserve = ref(0)
let reserveObserver: ResizeObserver | null = null

// Высота панели плюс её отступ от низа вьюпорта: при максимальной прокрутке
// контент заканчивается ровно над баннером. offsetHeight не зависит от
// transform входной анимации, а bottom — использованное значение CSS.
function measureReserve() {
  if (props.placement !== 'landing' || !visible.value) return
  const panel = panelRef.value
  if (!panel) return
  const bottomGap = Number.parseFloat(getComputedStyle(panel).bottom) || 0
  const next = Math.ceil(panel.offsetHeight + bottomGap)
  if (next === reserve.value) return
  reserve.value = next
  notifyLayout()
}

// Высота документа изменилась — сообщаем странице, чтобы ScrollTrigger
// пересчитал пины. Событие уходит после того, как Vue применил height.
async function notifyLayout() {
  await nextTick()
  window.dispatchEvent(new Event('resize'))
}

function dropReserve() {
  if (reserve.value === 0) return
  reserve.value = 0
  notifyLayout()
}

watch(panelRef, (panel) => {
  reserveObserver?.disconnect()
  reserveObserver = null
  if (!panel) return
  if (typeof ResizeObserver !== 'undefined') {
    reserveObserver = new ResizeObserver(() => measureReserve())
    reserveObserver.observe(panel)
  }
  measureReserve()
})

watch(visible, async (isVisible) => {
  if (!isVisible) return
  await nextTick()
  measureReserve()
})

onMounted(() => {
  window.addEventListener('resize', measureReserve)
})

onBeforeUnmount(() => {
  reserveObserver?.disconnect()
  reserveObserver = null
  window.removeEventListener('resize', measureReserve)
})

function accept() {
  acceptConsent()
  liveMessage.value = 'Cookie разрешены'
}

function decline() {
  declineConsent()
  liveMessage.value = 'Cookie не ставим'
}
</script>

<style scoped lang="scss">
.consent {
  --consent-bottom: calc(
    var(--board-dock-end) + var(--board-island-height) + var(--space-2)
  );

  // Локальная константа ширины карточки: не хардкод отступа, а размер
  // читаемой панели. 560 px вместо 480 (просьба владельца): замер на 632×570
  // показал, что при 560 и 608 px высота мобильной полосы одинаковая —
  // 111 px вместо 132 px, баннер поднимается на 21 px и меньше ест сцену.
  // Там, где потолок не связывает (390 px), раскладка не меняется.
  --consent-max-width: 560px;

  &--landing {
    --consent-bottom: var(--board-dock-end);
  }
}

.consent__panel {
  position: fixed;
  inset-inline: var(--space-3);
  inset-block-end: var(--consent-bottom);
  z-index: calc(var(--z-sticky) + 50);
  display: flex;
  align-items: center;
  gap: var(--panel-gap);
  margin-inline: auto;
  max-inline-size: var(--consent-max-width);
  box-sizing: border-box;

  // Стекло по технологии навбара (pages/onboarding.vue .nav на скролле):
  // заполнение --color-bg через color-mix + --glass-filter (blur + saturate).
  // Уровень навбара (62% светлая / 55% + brightness(0.72) тёмная) не держал
  // 4.5:1 для основного текста: худшие пиксели шейдера под плашкой давали
  // 2,2–3,3:1. Подложка усилена до 80% / 85% + brightness(0.5) — замер
  // scripted-репликой на живом лендинге по всем брейкпоинтам и темам.
  --consent-glass-filter: var(--glass-filter);
  background: color-mix(in srgb, var(--color-bg) 80%, transparent);
  -webkit-backdrop-filter: var(--consent-glass-filter);
  backdrop-filter: var(--consent-glass-filter);
  border: var(--ui-border);
  box-shadow: var(--shadow-sm);
  color: var(--color-text-primary);

  @supports not (
    (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))
  ) {
    background: var(--glass-surface-strong);
  }

  @include nest-shell(var(--radius-lg), var(--space-4));

  @include mobile {
    // Компакт (вердикт Кисти): панель — низкая полоса у края, а не треть
    // экрана, иначе фиксированный баннер перекрывает зону касания шевронов
    // в пине #flow (e2e onboarding.spec.ts:564: 9/9 точек elementFromPoint).
    // Заголовок скрыт визуально (aria-label региона остаётся), текст —
    // короткая мобильная форма со ссылкой на политику в конце видимой
    // строки, кнопки в ряд по 44px. Диктовка стала втрое длиннее и полоса
    // выросла до 195 px — выше зоны шевронов. Слова не режем, поэтому
    // вертикаль поджимаем токенами: отступ плашки space-4→space-2, зазор
    // copy↔actions panel-gap→space-1. measureReserve берёт фактический
    // offsetHeight панели и остаётся корректным.
    flex-direction: column;
    align-items: stretch;
    padding: var(--space-2);
    gap: var(--space-1);

    .consent__title {
      // Тот же приём, что у .consent__live: в потоке не занимает ни пикселя.
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      margin: 0;
      overflow: hidden;
      clip: rect(0 0 0 0);
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .consent__text--full {
      display: none;
    }

    .consent__text--short {
      display: block;
    }
  }
}

// Тёмная тема — :root без .light-theme: дополнительно гасим backdrop
// brightness(0.5) и поднимаем заливку до 85%: на уровне навбара (55% +
// brightness(0.72)) основной текст давал 2,2–2,4:1 против светлых ячеек
// шейдера под плашкой.
html:not(.light-theme) .consent__panel {
  --consent-glass-filter: var(--glass-filter) brightness(0.5);
  background: color-mix(in srgb, var(--color-bg) 85%, transparent);
}

.consent__copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.consent__title {
  @include heading-3;
  @include text-ellipsis;
}

.consent__text {
  margin: 0;
  @include body-text;
  color: var(--color-text-secondary);
}

// Короткая мобильная форма видна только на мобильном (полная — только на
// десктопе): панель-полоса не должна доедать высоту вьюпорта.
.consent__text--short {
  display: none;
}

.consent__panel .consent__link {
  display: inline;
  @include inline-link;
  text-decoration: underline;
}

.consent__actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-2);

  @include mobile {
    // Кнопки в ряд: две цели по 44px в строку вместо двух строк-плашек —
    // так панель остаётся полосой (вердикт Кисти, см. .consent__panel).
    align-items: stretch;
  }
}

// Вложенный радиус через nest-item: формула max(0, --radius-lg − --space-4).
.consent__panel .consent__button {
  @include nest-item;

  @include mobile {
    flex: 1;
    min-block-size: var(--touch-target);
  }
}

// Полоса запаса — обычный блок в потоке: её высоту задаёт скрипт по реальной
// панели. Фон не рисуем, чтобы не спорить с футером и Lenis.
.consent__reserve {
  inline-size: 100%;
  pointer-events: none;
}

// Live-регион переживает исчезновение баннера и объявляет результат выбора.
.consent__live {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

.consent-enter-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.consent-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.consent-enter-from,
.consent-leave-to {
  opacity: 0;
  transform: translateY(var(--space-2));
}

@media (prefers-reduced-motion: reduce) {
  .consent-enter-active,
  .consent-leave-active {
    transition: opacity var(--duration-fast) var(--ease-standard);
  }

  .consent-enter-from,
  .consent-leave-to {
    transform: none;
  }
}
</style>
