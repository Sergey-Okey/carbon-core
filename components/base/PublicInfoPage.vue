<template>
  <main ref="page" class="public-page">
    <nav class="public-nav" aria-label="Публичная навигация">
      <div class="public-nav__identity">
        <NuxtLink class="brand" to="/">COF</NuxtLink>
        <ThemeToggleButton />
      </div>
      <div class="public-nav__links" role="group" aria-label="Публичные страницы">
        <NuxtLink to="/roadmap">Roadmap</NuxtLink>
        <NuxtLink to="/privacy" active-class="active">Конфиденциальность</NuxtLink>
        <NuxtLink to="/terms" active-class="active">Условия</NuxtLink>
        <NuxtLink to="/support" active-class="active">Поддержка</NuxtLink>
      </div>
    </nav>
    <article>
      <header>
        <p class="eyebrow">{{ eyebrow }}</p>
        <h1>{{ title }}</h1>
        <p class="lead">{{ lead }}</p>
      </header>
      <div class="document-content">
        <slot />
      </div>
    </article>
    <footer>
      <span>COF Board</span>
      <div class="doc-footer__tail">
        <a href="mailto:sergeyborisov_1@vk.ru">sergeyborisov_1@vk.ru</a>
        <SocialLinks compact />
      </div>
    </footer>
  </main>
</template>

<script setup lang="ts">
import { isNavigationFailure, NavigationFailureType } from 'vue-router'

defineProps<{ eyebrow: string; title: string; lead: string }>()

const page = ref<HTMLElement | null>(null)
const route = useRoute()
const router = useRouter()

// Nuxt normally scrolls the window. These documents have their own scroll container.
function showSection(hash: string) {
  if (!hash) {
    page.value?.scrollTo({ top: 0 })
    return
  }
  const heading = document.getElementById(hash.slice(1))
  if (!heading || !page.value?.contains(heading) || !heading.matches('h2')) return
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
  heading.scrollIntoView({ block: 'start' })
}

let stopNavigation: (() => void) | undefined
onMounted(() => {
  showSection(route.hash)
  // Selecting the same anchor again doesn't trigger the route watcher.
  stopNavigation = router.afterEach((to, _from, failure) => {
    if (to.hash && isNavigationFailure(failure, NavigationFailureType.duplicated)) {
      showSection(to.hash)
    }
  })
})
onBeforeUnmount(() => stopNavigation?.())
watch(() => route.hash, showSection, { flush: 'post' })
</script>

<style scoped lang="scss">
.public-page {
  position: fixed;
  inset: 0;
  z-index: 10;
  min-block-size: 100dvh;
  padding: clamp(var(--space-4), 4vw, var(--space-12));
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
  overflow-wrap: anywhere;
  background: var(--bg);
  color: var(--text);
}

.public-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  max-width: 820px;
  margin-inline: auto;
  padding-block-end: var(--space-6);
  border-bottom: var(--ui-border);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);

  .public-nav__identity {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    flex: none;
  }

  .public-nav__links {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    min-inline-size: 0;
    gap: var(--space-1) var(--space-4);
    color: var(--dim);
  }

  a {
    @include inline-link;
    min-block-size: var(--touch-target);
    display: inline-flex;
    align-items: center;
    color: var(--color-text-secondary);
    font-size: var(--body-size);
    font-weight: var(--weight-medium);
    line-height: var(--body-leading);
  }

  a.active,
  a:hover {
    color: var(--color-text-primary);
  }

  .brand {
    color: var(--text);
    font-family: var(--font-display);
    font-size: var(--text-md);
  }
}

article {
  max-width: 820px;
  margin-inline: auto;
  padding-block: clamp(var(--space-12), 8vw, var(--space-16));
  font-size: var(--body-size);
  line-height: var(--leading-relaxed);

  header {
    padding-block-end: var(--space-6);
    border-bottom: var(--ui-border);
  }

  :deep(h2) {
    @include heading-2;
    margin-block: var(--space-8) var(--space-3);
    scroll-margin-block-start: var(--space-6);
    color: var(--text);
    font-family: var(--font-display);
  }

  :deep(h2:focus-visible) {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: var(--space-1);
    border-radius: var(--radius-xs);
  }

  :deep(p + p) {
    margin-block-start: var(--space-3);
  }

  :deep(ul) {
    display: grid;
    gap: var(--space-3);
    margin-block: var(--space-2) var(--space-4);
    padding-inline-start: var(--space-5);
  }

  :deep(a) {
    @include inline-link;
    font-weight: var(--weight-semibold);
  }

  :deep(nav) {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-5);
    margin-block-end: var(--space-4);
  }

  :deep(nav a) {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    line-height: var(--body-leading);
  }

  :deep(.document-actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-block-start: var(--space-4);
  }

  :deep(.document-actions a) {
    min-block-size: var(--touch-target);
    max-inline-size: 100%;
    display: inline-flex;
    align-items: center;
    padding: var(--space-2) var(--space-4);
    border: var(--ui-border);
    border-radius: var(--border-radius-sm);
    background: color-mix(in srgb, var(--surface) 72%, transparent);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-decoration: none;
    transition:
      color var(--transition-standard),
      background var(--transition-standard),
      border-color var(--transition-standard);

    &:hover:not(.primary) {
      color: var(--color-text-primary);
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    }
  }

  :deep(.document-actions a.primary) {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--bg);
  }
}

.document-content {
  max-inline-size: 72ch;
  padding-block-start: var(--space-3);
}

.eyebrow {
  margin-bottom: var(--space-3);
  color: var(--dim);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-transform: uppercase;
}

h1 {
  font-family: var(--font-display);
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--heading-display-leading);
  overflow-wrap: break-word;
  hyphens: manual;
  -webkit-hyphens: manual;
}

.lead {
  max-width: 58ch;
  margin-top: var(--space-5);
  font-size: var(--text-md);
}

footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  max-width: 820px;
  margin-inline: auto;
  margin-block-start: var(--space-8);
  padding-block: var(--space-6);
  border-top: var(--ui-border);
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  font-weight: var(--weight-normal);
  line-height: var(--body-leading);

  a {
    @include inline-link;
  }
}

.doc-footer__tail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
}

@media (max-width: 640px) {
  .public-page {
    padding-inline: max(var(--space-3), env(safe-area-inset-left, 0px)) max(var(--space-3), env(safe-area-inset-right, 0px));
  }

  .public-nav {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-content: stretch;
    gap: var(--space-1);
    padding-block-end: var(--space-3);

    .public-nav__links {
      justify-content: flex-start;
    }
  }

  article {
    padding-block: var(--space-8) var(--space-14);

    :deep(nav) {
      column-gap: var(--space-4);
    }

    :deep(ul) {
      padding-inline-start: var(--space-4);
    }

    :deep(.document-actions) {
      display: grid;
      gap: var(--space-2);
      margin-block-start: var(--space-6);
    }

    :deep(.document-actions a) {
      justify-content: center;
      text-align: center;
    }
  }

  footer {
    display: grid;
  }
}

@media print {
  .public-page {
    position: static;
    min-block-size: auto;
    overflow: visible;
    padding: 0;
    background: transparent;
    color: initial;
    color-scheme: light;
  }

  .public-nav,
  footer,
  article :deep(nav),
  article :deep(button) {
    display: none;
  }

  article {
    padding: 0;
  }

  .document-content {
    max-inline-size: none;
  }

  article :deep(ul) {
    display: block;
  }

  article :deep(h2) {
    break-after: avoid;
  }

  article :deep(a),
  article :deep(h2),
  .eyebrow {
    color: inherit;
    outline: none;
  }
}
</style>
