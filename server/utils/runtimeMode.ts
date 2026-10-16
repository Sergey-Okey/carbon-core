import { createError } from 'h3'


export type RuntimeMode = 'local' | 'production'

export function getRuntimeMode(): RuntimeMode {
  return useRuntimeConfig().runtimeMode === 'production' ? 'production' : 'local'
}

export function isLocalRuntime() {
  return getRuntimeMode() === 'local'
}


export const LOCAL_MODE_MESSAGE = 'Cloud features are disabled in local mode'


export function requireCloudRuntime() {
  if (isLocalRuntime()) {
    throw createError({ statusCode: 503, statusMessage: LOCAL_MODE_MESSAGE })
  }
}
