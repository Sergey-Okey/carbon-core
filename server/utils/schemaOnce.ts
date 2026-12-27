// Cache the in-flight promise as well as successful initialization. Concurrent
// cold requests must not run the same CREATE/ALTER statements independently.
const schemaPromises = new Map<string, Promise<void>>()

export function ensureSchemaOnce(key: string, run: () => Promise<void>): Promise<void> {
  const existing = schemaPromises.get(key)
  if (existing) return existing

  const pending = Promise.resolve().then(run).catch((error: unknown) => {
    // Do not remove a replacement initialized after an explicit cache reset.
    if (schemaPromises.get(key) === pending) schemaPromises.delete(key)
    throw error
  })
  schemaPromises.set(key, pending)
  return pending
}

export function resetSchemaOnceCache() {
  schemaPromises.clear()
}
