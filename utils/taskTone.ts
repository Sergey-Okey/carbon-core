// Цвета для задач и привычек без тега: та же палитра, что в аналитике,
// чтобы сущность была одного цвета во всём продукте.
export const TASK_FALLBACK_TONES = [
  'var(--success)',
  'var(--warning)',
  'var(--gold)',
  'var(--bronze)',
  'var(--error)',
  'var(--accent)',
]

export function hashToneIndex(input: string): number {
  let hash = 0
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) >>> 0
  }
  return hash % TASK_FALLBACK_TONES.length
}

export function taskFallbackTone(id: string): string {
  return TASK_FALLBACK_TONES[hashToneIndex(id)]
}
