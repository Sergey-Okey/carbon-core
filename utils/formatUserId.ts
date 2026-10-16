

export function isNumericUserCode(value: string) {
  return /^\d{6,12}$/.test(value.trim())
}

export function formatUserCode(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length < 6) return value.trim()
  if (digits.length <= 8) return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim()
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim()
}


export function displayUserCode(user: { id?: string; code?: string } | null | undefined) {
  const code = String(user?.code || '').trim()
  if (isNumericUserCode(code)) return formatUserCode(code)
  const id = String(user?.id || '').trim()
  if (isNumericUserCode(id)) return formatUserCode(id)
  return ''
}
