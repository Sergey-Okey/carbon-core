# Аспект 01: стек и зависимости

## Версии

Снимок с `package.json`: Node ≥ 22.22.3, Nuxt 4.6, Vue 3.5, vue-router 5.4, Pinia 4.1, TypeScript 6.0 (strict), vue-tsc 3.3, SCSS (sass 1.106), stylelint 17, ESLint 10, Vitest 5, Playwright.

Это снимок, не истина. Перед новой зависимостью смотри `package.json` и [AGENTS.md](../../AGENTS.md), а не этот текст.

## Обязательное

- **TypeScript strict.** `any` запрещён. Вместо него: `unknown` плюс сужение, дженерик, `satisfies`. Приведение `<T>` без проверки — тот же `any`, только незаметнее.
- **Vue 3 Composition API, `<script setup lang="ts">`.** Options API в новом коде не появляется.
- **Единая система токенов.** Цвета, отступы, радиусы, шрифты — из `assets/styles/tokens/`. Значения в компонентах напрямую не пишутся: [05-spacing.md](05-spacing.md), [06-visual.md](06-visual.md).
- **Pinia — только если данные нужны в двух и более местах.** Пропсы, локальное состояние и composable предпочтительнее стора.
- **Nuxt автоподключает** `components/`, `composables/`, `utils/`. Ручной импорт компонента — сигнал, что файл лежит не в той папке.

## Запрещено

- UI-библиотеки и утилитарные фреймворки: Tailwind, Headless UI, shadcn, Element, Vuetify, MUI.
- Вторая chart-библиотека рядом с уже выбранной.
- Третья система иконок. Есть две: `@phosphor-icons/vue` и `lucide-vue-next`.
- Новая зависимость без явного согласия владельца.

## Сервер

Nitro и PostgreSQL (`pg`). Схема — `server/utils/ensureSchema.ts` и `server/plugins/00-ensure-schema.ts`, каталога миграций нет ([02-structure.md](02-structure.md)). Режим, клиент БД и лимиты — через `server/utils/**`, не через `process.env` напрямую.

## Как просить зависимость

Нужна библиотека — приносишь владельцу пять пунктов: задачу, вес в бандле, чем можно обойтись без неё, риск supply chain (OWASP A03), цену отказа. Решение его, не твоё.
