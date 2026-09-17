<template>
  <ErrorDocPage
    :code="doc.code"
    :eyebrow="doc.eyebrow"
    :title="doc.title"
    :description="doc.description"
    :joke="doc.joke"
    :primary-label="doc.primaryLabel"
    :primary-action="doc.primaryAction"
  />
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{
  error: NuxtError
}>()

type ErrorDoc = {
  code: number
  eyebrow: string
  title: string
  description: string
  joke: string
  primaryLabel: string
  primaryAction: 'home' | 'reload'
}

const docs: Record<number, ErrorDoc> = {
  401: {
    code: 401,
    eyebrow: 'Нужен вход',
    title: 'Сюда пускают только после знакомства',
    description: 'Чтобы открыть эту часть приложения, сначала войдите в профиль.',
    joke: 'Дверь не заперта. Она просто делает вид, что очень серьёзная.',
    primaryLabel: 'На главную',
    primaryAction: 'home',
  },
  403: {
    code: 403,
    eyebrow: 'Доступ ограничен',
    title: 'Для этого действия прав не хватило',
    description: 'Запрос понятен, но текущий доступ его не покрывает.',
    joke: 'Охрана вежливая, но непреклонная.',
    primaryLabel: 'На главную',
    primaryAction: 'home',
  },
  404: {
    code: 404,
    eyebrow: 'Страница не найдена',
    title: 'Похоже, маршрут ушёл в отпуск',
    description: 'Ссылка могла устареть, измениться или страница была перемещена.',
    joke: 'Мы поискали под диваном. Там тоже пусто.',
    primaryLabel: 'На главную',
    primaryAction: 'home',
  },
  429: {
    code: 429,
    eyebrow: 'Слишком много запросов',
    title: 'Сервер просит чуть замедлиться',
    description: 'Запросов было слишком много за короткое время. Подождите немного и попробуйте снова.',
    joke: 'Даже API любит паузы.',
    primaryLabel: 'Обновить страницу',
    primaryAction: 'reload',
  },
  503: {
    code: 503,
    eyebrow: 'Сервис временно недоступен',
    title: 'Сейчас идёт техническая пауза',
    description: 'Сервис временно недоступен. Обычно это быстро проходит — обновите страницу чуть позже.',
    joke: 'Сервер ушёл за кофе. Без разрешения.',
    primaryLabel: 'Обновить страницу',
    primaryAction: 'reload',
  },
  500: {
    code: 500,
    eyebrow: 'Внутренняя ошибка',
    title: 'Что-то внутри решило импровизировать',
    description: 'Мы не планировали такой сценарий. Попробуйте перезагрузить страницу.',
    joke: 'Код уверял, что всё под контролем. Код, как выяснилось, преувеличивал.',
    primaryLabel: 'Обновить страницу',
    primaryAction: 'reload',
  },
}

const doc = computed(() => {
  const raw = Number(props.error?.statusCode || 500)
  const code = Number.isFinite(raw) ? raw : 500
  return docs[code] || { ...docs[500], code }
})

useSeoMeta({
  title: () => `${doc.value.code} — ${doc.value.eyebrow}`,
  description: () => doc.value.description,
  robots: 'noindex, nofollow',
})
</script>
