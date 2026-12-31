export type TimiSyncResult = 'persisted' | 'persisted-paused' | 'conflict' | 'unavailable'
type Marker = { requestId: string; phase: 'applying' | 'blocked'; lock?: boolean }
type Publisher = (owner: string, requestId: string, baseFingerprint: string) => Promise<TimiSyncResult>
type Baseline = (owner: string, requestId: string) => Promise<string | undefined>

const key = (owner: string) => 'cof-timi-sync-pending:' + owner

// A pending proposal prevents periodic/debounced/manual untagged sync, even
// after a reload. The marker contains no workspace data or credentials.
export function createTimiSyncGate(storage: () => Storage | undefined = () => {
  try { return globalThis.localStorage } catch { return undefined }
}) {
  const markers = new Map<string, Marker>()
  const observing = new Set<string>()
  const releases = new Map<string, () => void>()
  const lockKey = (owner: string, requestId: string) => key(owner) + ':' + requestId
  // A tab that is still publishing owns the lock until completion. Closing
  // that tab releases the lock even if the request never settled.
  function hold(owner: string, requestId: string) {
    const locks = globalThis.navigator?.locks
    if (!locks) return false
    const name = lockKey(owner, requestId)
    const held = new Promise<void>(resolve => releases.set(name, resolve))
    void locks.request(name, () => held).catch(() => releases.delete(name))
    return true
  }
  function release(owner: string, requestId: string) {
    const name = lockKey(owner, requestId)
    releases.get(name)?.()
    releases.delete(name)
  }
  let publisher: Publisher | undefined
  let baseline: Baseline | undefined
  function read(owner: string): Marker | undefined {
    const cached = markers.get(owner)
    try {
      const raw = storage()?.getItem(key(owner))
      if (!raw) {
        // A peer completed or cancelled its own live transaction. A tab
        // which only observed it must return to normal CAS reconciliation.
        if (observing.delete(owner)) markers.delete(owner)
        return markers.get(owner)
      }
      const value = JSON.parse(raw) as Marker
      if (typeof value.requestId === 'string') {
        if (cached?.requestId === value.requestId && value.phase === 'applying') return cached
        if (value.phase === 'applying') observing.add(owner)
        else observing.delete(owner)
        // A recovered or other-tab marker cannot reuse a lost, frozen body.
        const blocked: Marker = { requestId: value.requestId, phase: 'blocked' }
        markers.set(owner, blocked)
        return blocked
      }
    } catch { /* local browser storage may be unavailable */ }
    return cached
  }
  function write(owner: string, marker: Marker): boolean {
    observing.delete(owner)
    if (marker.phase === 'blocked') release(owner, marker.requestId)
    markers.set(owner, marker)
    try {
      const disk = storage()
      if (!disk) return false
      const raw = JSON.stringify(marker)
      disk.setItem(key(owner), raw)
      return disk.getItem(key(owner)) === raw
    } catch { return false }
  }
  function clear(owner: string, requestId: string) {
    if (read(owner)?.requestId !== requestId) return false
    release(owner, requestId)
    markers.delete(owner)
    try { storage()?.removeItem(key(owner)) } catch { /* fail closed on reload */ }
    return true
  }
  return {
    active(owner: string) { return read(owner) !== undefined },
    blocked(owner: string) { return read(owner)?.phase === 'blocked' },
    requestId(owner: string) { return read(owner)?.requestId },
    begin(owner: string, requestId: string) {
      if (!owner || !requestId || read(owner)) return false
      if (!write(owner, { requestId, phase: 'applying', lock: hold(owner, requestId) })) {
        release(owner, requestId)
        // If a reload cannot see a durable guard, do not mutate cloud data.
        markers.delete(owner)
        return false
      }
      return true
    },
    cancel: clear,
    block(owner: string, requestId: string) {
      if (read(owner)?.requestId === requestId) write(owner, { requestId, phase: 'blocked' })
    },
    register(handler: Publisher, captureBaseline: Baseline) {
      publisher = handler
      baseline = captureBaseline
      return () => { if (publisher === handler) { publisher = undefined; baseline = undefined } }
    },
    async prepare(owner: string, requestId: string): Promise<string | undefined> {
      if (read(owner)?.requestId !== requestId || read(owner)?.phase !== 'applying') return undefined
      try { return await baseline?.(owner, requestId) } catch { return undefined }
    },
    async publish(owner: string, requestId: string, baseFingerprint: string): Promise<TimiSyncResult> {
      const marker = read(owner)
      if (!marker || marker.requestId !== requestId || marker.phase !== 'applying') return 'unavailable'
      let result: TimiSyncResult = 'unavailable'
      try { result = publisher ? await publisher(owner, requestId, baseFingerprint) : 'unavailable' } catch { /* unknown transport outcome */ }
      if (read(owner)?.requestId === requestId) {
        if (result === 'persisted') clear(owner, requestId)
        else write(owner, { requestId, phase: 'blocked' })
      }
      return result
    },
    async canRecover(owner: string, requestId: string): Promise<boolean> {
      const current = read(owner)
      if (current?.phase !== 'blocked' || current.requestId !== requestId) return false
      try {
        const disk = storage()
        if (!disk) return false
        const raw = disk.getItem(key(owner))
        // A peer may already have cleared its marker; this tab must still
        // reconcile its draft before resuming untagged sync.
        if (!raw) return true
        const saved = JSON.parse(raw) as Marker
        if (saved.requestId !== requestId) return false
        if (saved.phase === 'blocked') return true
        if (saved.phase !== 'applying' || saved.lock !== true || !globalThis.navigator?.locks) return false
        return await navigator.locks.request(lockKey(owner, requestId), { ifAvailable: true },
          lock => !!lock && disk.getItem(key(owner)) === raw)
      } catch { return false }
    },
    // Called after verified backup and cloud pull.
    recover(owner: string, requestId: string) {
      return read(owner)?.phase === 'blocked' && clear(owner, requestId)
    },
  }
}

export const timiSyncGate = createTimiSyncGate()

const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown) => {
  if (!object(value)) return undefined
  if (typeof value.id === 'string') return 'id:' + value.id
  if (typeof value.taskId === 'string' && typeof value.at === 'number') return 'entry:' + value.taskId + ':' + value.at
  if (typeof value.date === 'string') return 'date:' + value.date
  return undefined
}
const keyed = (value: unknown[]): boolean => value.every(item => id(item) !== undefined) && new Set(value.map(id)).size === value.length

/**
 * Revert a rejected optimistic write without undoing unrelated local changes.
 * Three-way compare before/Timi-after/current. Later edits win. An edited
 * Timi-created entity is retained as a local draft, never silently deleted.
 */
export function revertTimiDelta<T>(before: T, after: T, current: T): T {
  function revert(a: unknown, b: unknown, c: unknown): unknown {
    if (equal(a, b)) return c
    if (equal(b, c)) return a
    if (Array.isArray(a) && Array.isArray(b) && Array.isArray(c) &&
        keyed(a) && keyed(b) && keyed(c)) {
      const prior = new Map(a.map(item => [id(item)!, item]))
      const applied = new Map(b.map(item => [id(item)!, item]))
      const present = new Set(c.map(item => id(item)!))
      const result = c.flatMap(item => {
        const key = id(item)!
        const restored = revert(prior.get(key), applied.get(key), item)
        return restored === undefined ? [] : [restored]
      })
      // An item removed by Timi and still absent can be restored. An item
      // removed independently after an update is not resurrected.
      for (const [key, item] of prior) if (!applied.has(key) && !present.has(key)) {
        const priorIndex = a.findIndex(entry => id(entry) === key)
        const nextId = a.slice(priorIndex + 1).map(id).find(next => result.some(row => id(row) === next))
        const nextIndex = nextId ? result.findIndex(row => id(row) === nextId) : result.length
        result.splice(nextIndex, 0, item)
      }
      return result
    }
    if (object(a) && object(b) && object(c)) {
      const result = { ...c }
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const value = revert(a[key], b[key], c[key])
        if (value === undefined) delete result[key]
        else result[key] = value
      }
      return result
    }
    return c
  }
  return revert(before, after, current) as T
}
