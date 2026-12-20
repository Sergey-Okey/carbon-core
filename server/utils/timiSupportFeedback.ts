export const supportApproaches = {
  'small-step': 'Один короткий, выполнимый шаг; не список задач.',
  'direct': 'Коротко назови главное и объясни почему. Без общих подбадриваний.',
  'reflection': 'Сначала помоги заметить результат или препятствие; один точный вопрос.',
  'options': 'Дай два реалистичных варианта и поясни, когда выбрать каждый.',
} as const

export type SupportApproach = keyof typeof supportApproaches

export function isSupportApproach(value: unknown): value is SupportApproach {
  return typeof value === 'string' && Object.hasOwn(supportApproaches, value)
}

type Feedback = { kind: 'save'; approach: SupportApproach } | { kind: 'show' | 'forget' | 'help' }

export function parseSupportFeedback(input: string): Feedback | null {
  const clean = input.trim().replace(/^тими[,:—\s-]+/iu, '').replace(/[.!?]+$/u, '').trim().toLowerCase()
  if (/^(?:как ты подстраиваешься|покажи (?:мой )?стиль поддержки)$/u.test(clean)) return { kind: 'show' }
  if (/^(?:забудь|сбрось) (?:мой )?стиль поддержки$/u.test(clean)) return { kind: 'forget' }
  const exact = clean.match(/^(?:мне помогает|мне помогают|поддерживай меня так:|стиль поддержки:) ?(.+)$/u)?.[1]?.trim()
  if (exact) {
    if (/^(?:один (?:маленький |короткий )?шаг|маленькие шаги)$/u.test(exact)) return { kind: 'save', approach: 'small-step' }
    if (/^(?:краткость|прямота|коротко и по делу|без мотивационных фраз)$/u.test(exact)) return { kind: 'save', approach: 'direct' }
    if (/^(?:вопросы|разбор прогресса|разбор того, что мешает)$/u.test(exact)) return { kind: 'save', approach: 'reflection' }
    if (/^(?:два варианта|выбор из двух вариантов)$/u.test(exact)) return { kind: 'save', approach: 'options' }
  }
  return /^(?:поддерживай меня так:|стиль поддержки:)(?:\s|$)/u.test(clean) ? { kind: 'help' } : null
}
