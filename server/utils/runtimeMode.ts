import { createError } from 'h3'

/**
 * Runtime modes, one switch in nuxt.config.ts.
 *
 * - `production` — облако включено: Postgres, sync, аккаунты, общие доски, платежи.
 * - `local` — простой дев-сервер: базы нет, приложение живёт на данных устройства,
 *   облачные ручки честно отвечают 503 вместо ожидания таймаута подключения.
 *
 * Серверный код спрашивает режим здесь, а не читает env напрямую: тогда правило
 * живёт в одном месте, и дев-режим не протекает в прод по недосмотру.
 */
export type RuntimeMode = 'local' | 'production'

export function getRuntimeMode(): RuntimeMode {
  return useRuntimeConfig().runtimeMode === 'production' ? 'production' : 'local'
}

export function isLocalRuntime() {
  return getRuntimeMode() === 'local'
}

/** Same wording everywhere, so logs and API errors stay recognisable. */
export const LOCAL_MODE_MESSAGE = 'Cloud features are disabled in local mode'

/**
 * Guard for cloud-only endpoints. Call it first: in local mode the answer is a
 * clear 503 instead of a database round-trip that ends in a five-second timeout.
 */
export function requireCloudRuntime() {
  if (isLocalRuntime()) {
    throw createError({ statusCode: 503, statusMessage: LOCAL_MODE_MESSAGE })
  }
}
