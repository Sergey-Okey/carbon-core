export function getBackendUrl(path: string) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return normalizedPath
}

export function getBackendFetchOptions() {
  
  return { credentials: 'include' as const }
}


export function getCaptchaErrorMessage(error: unknown) {
  if (typeof error !== 'object' || error === null) return ''
  const candidate = error as {
    statusMessage?: unknown
    data?: { statusMessage?: unknown; message?: unknown }
  }
  const message = String(
    candidate.data?.statusMessage ||
      candidate.statusMessage ||
      candidate.data?.message ||
      ''
  )
  return /робот|Проверка не прошла/i.test(message) ? message : ''
}
