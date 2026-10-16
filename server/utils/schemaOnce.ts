const readyKeys = new Set<string>()


export async function ensureSchemaOnce(key: string, run: () => Promise<void>) {
  if (readyKeys.has(key)) return
  await run()
  readyKeys.add(key)
}

export function resetSchemaOnceCache() {
  readyKeys.clear()
}
