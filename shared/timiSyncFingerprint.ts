/** Platform-neutral canonical JSON shared by web, native and the server. */
export function canonicalTimiJson(item: unknown): string {
  if (item === null || typeof item !== 'object') return JSON.stringify(item ?? null) ?? 'null'
  if (Array.isArray(item)) return '[' + item.map(canonicalTimiJson).join(',') + ']'
  const record = item as Record<string, unknown>
  return '{' + Object.keys(record).sort().filter(key => record[key] !== undefined)
    .map(key => JSON.stringify(key) + ':' + canonicalTimiJson(record[key])).join(',') + '}'
}
export const timiSyncStateKeys = ['user','tasks','calendarEvents','branches','rewards','tags','ui','settings'] as const
/** Input for SHA-256 UTF-8. Match server parseSyncPayload and its JSON normalization. */
export function timiSyncFingerprintInput(body: Record<string, unknown>): string {
  const state: Record<string, unknown> = {}
  for (const key of timiSyncStateKeys) if (body[key] !== undefined) state[key] = body[key]
  return canonicalTimiJson(JSON.parse(JSON.stringify(state).replaceAll('\\u0000','')))
}
