import { timiSyncFingerprintInput } from './timiSyncFingerprint.ts'

export type PersonalSyncBase = {
  cloud: string
  local: string
}
export type PersonalSyncDecision = 'pull' | 'push' | 'keep' | 'conflict'
export const isSyncFingerprint = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

/** Only two proven client-generated fields are non-semantic on the initial v1→v2 migration. Never use this projection as a CAS fingerprint. */
export function equivalentLegacyWorkspace(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  function normalized(input: Record<string, unknown>): string | undefined {
    const value = JSON.parse(timiSyncFingerprintInput(input)) as Record<string, unknown>
    const record = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item)
    if (value.branches !== undefined) {
      if (!record(value.branches)) return undefined
      const revision = value.branches.graphRevision
      if (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)) return undefined
      delete value.branches.graphRevision
    }
    if (value.settings !== undefined) {
      if (!record(value.settings)) return undefined
      const date = value.settings.lastBackupDate
      if (date !== undefined && date !== null && !(typeof date === 'string' && Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date)) return undefined
      delete value.settings.lastBackupDate
    }
    return timiSyncFingerprintInput(value)
  }
  try { const left = normalized(a); return left !== undefined && left === normalized(b) } catch { return false }
}

export async function personalSyncFingerprint(workspace: Record<string, unknown>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(timiSyncFingerprintInput(workspace)))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Remote and normalized local fingerprints may differ. Only a tab's own
 * baseline proves that its unsaved local edit descends from the current cloud.
 * A new tab may use the last global ack only to prove a clean snapshot. */
export function decidePersonalSync(input: {
  remote: string
  local: string
  tab?: PersonalSyncBase
  acknowledged?: PersonalSyncBase
  fresh: boolean
  reset: boolean
  resetBaseline?: string
  blocked: boolean
}): PersonalSyncDecision {
  if (input.blocked) return 'conflict'
  if (input.reset) return input.resetBaseline === input.remote && input.tab?.cloud === input.remote ? 'push' : 'conflict'
  if (input.local === input.remote) return 'keep'
  if (input.fresh) return 'pull'
  if (input.tab) {
    if (input.local === input.tab.local) return 'pull'
    return input.remote === input.tab.cloud ? 'push' : 'conflict'
  }
  if (input.local === input.acknowledged?.local) return 'pull'
  return 'conflict'
}

type Disk = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'>
type ArchivedDraft = { marker: string; value: string; backup: string; pending: boolean }
const prefix = 'cof-personal-sync-v2:'

export function personalRecoveryTime(owner: string, key: string): number | undefined {
  if (!owner) return
  const personal = prefix + owner + ':recovery:'
  const timi = 'cof-timi-conflict-backup:' + owner + ':'
  // Older Timi recoveries used a separate key per request.
  const match = key.startsWith(personal)
    ? /^(\d+):[a-zA-Z0-9-]+$/.exec(key.slice(personal.length))
    : key.startsWith(timi) && /^[^:]+:recovery:(\d+)$/.exec(key.slice(timi.length))
  if (!match) return
  const time = Number(match[1])
  if (Number.isFinite(new Date(time).getTime())) return time
}

export function personalRecoveryKeys(owner: string, disk: Pick<Storage, 'key' | 'length'>): string[] {
  if (!owner) return []
  const entries: { key: string; time: number }[] = []
  for (let index = 0; index < disk.length; index++) {
    const key = disk.key(index)
    if (!key) continue
    const time = personalRecoveryTime(owner, key)
    if (time !== undefined) entries.push({ key, time })
  }
  return entries.sort((a, b) => b.time - a.time).map(entry => entry.key)
}

export const PERSONAL_WORKSPACE_OWNER_KEY = prefix + 'owner'
export function createPersonalSyncJournal(tab: Disk, global: Disk, browsingContextId?: string) {
  function read(disk: Disk, key: string): PersonalSyncBase | undefined {
    try {
      const value = JSON.parse(disk.getItem(key) || 'null')
      if (value && isSyncFingerprint(value.cloud) && isSyncFingerprint(value.local)) return value
    } catch { /* missing/corrupt baseline is not proof */ }
    return undefined
  }
  const key = (owner: string) => prefix + owner
  const verifyWrite = (disk: Disk, name: string, value: string) => {
    disk.setItem(name, value)
    if (disk.getItem(name) !== value) throw new Error('Workspace sync metadata was not saved')
  }
  function tabId() {
    const name = prefix + 'tab'
    const existing = tab.getItem(name)
    if (browsingContextId && /^[a-zA-Z0-9-]{1,80}$/.test(browsingContextId)) {
      if (existing !== browsingContextId) verifyWrite(tab, name, browsingContextId)
      return browsingContextId
    }
    if (existing && /^[a-zA-Z0-9-]{1,80}$/.test(existing)) return existing
    const id = crypto.randomUUID()
    verifyWrite(tab, name, id)
    return id
  }
  const pendingKey = (owner: string) => key(owner) + ':pending:' + tabId()
  function archives(owner: string, includeOwnPending = false): ArchivedDraft[] {
    const result: ArchivedDraft[] = []
    const ownPending = pendingKey(owner)
    for (let index = 0; index < global.length; index++) {
      const marker = global.key(index)
      if (!marker) continue
      const pending = marker.startsWith(key(owner) + ':pending:')
      const quarantined = marker.startsWith(key(owner) + ':quarantined:')
      if (!pending && !quarantined || !includeOwnPending && marker === ownPending) continue
      const value = global.getItem(marker)
      if (!value) continue
      if (pending) {
        try {
          const workspace = JSON.parse(value)
          if (workspace && typeof workspace === 'object' && !Array.isArray(workspace)) {
            result.push({ marker, value, pending, backup: JSON.stringify({version:1, exportedAt:new Date().toISOString(), data:{}, workspace}) })
          }
        } catch { /* do not use corrupt data as proof */ }
      } else if (value.startsWith(key(owner) + ':recovery:')) {
        const backup = global.getItem(value)
        if (backup) result.push({ marker, value, pending, backup })
      }
    }
    return result
  }
  function backup(owner: string, workspace: unknown) {
    const raw = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: {}, workspace })
    // A retry can follow a partial backup (e.g. quota exhausted on a later
    // draft). Reuse only a verified exact copy belonging to this account.
    const expected = JSON.stringify(workspace)
    for (const backupKey of personalRecoveryKeys(owner, global)) {
      if (!backupKey.startsWith(key(owner) + ':recovery:')) continue
      const existing = global.getItem(backupKey)
      if (!existing) continue
      try {
        const saved = JSON.parse(existing)
        if (saved?.version === 1 && saved.data && typeof saved.data === 'object' &&
            JSON.stringify(saved.workspace) === expected) return { raw: existing, backupKey }
      } catch { /* a malformed older backup is not proof */ }
    }
    const backupKey = key(owner) + ':recovery:' + Date.now() + ':' + crypto.randomUUID()
    verifyWrite(global, backupKey, raw)
    return { raw, backupKey }
  }
  return {
    context: tabId,
    tab: (owner: string) => read(tab, key(owner)),
    acknowledged: (owner: string) => read(global, key(owner)),
    owner: () => global.getItem(PERSONAL_WORKSPACE_OWNER_KEY),
    // A pre-v2 cached identity is only a negative ownership signal, never lineage or shared-write authorization.
    legacyOwnerHint: () => global.getItem(prefix + 'legacy-owner-hint'),
    noteLegacyOwner(owner: string) {
      if (/^[a-zA-Z0-9_.:-]{1,128}$/.test(owner) && !global.getItem(PERSONAL_WORKSPACE_OWNER_KEY) && !global.getItem(prefix + 'legacy-owner-hint')) verifyWrite(global, prefix + 'legacy-owner-hint', owner)
    },
    readMergeAncestor(owner: string): { workspace: Record<string, unknown>; remote: Record<string, unknown> } | undefined {
      try {
        const saved = JSON.parse(tab.getItem(key(owner) + ':base-snapshot') || 'null')
        const base = read(tab, key(owner))
        const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
        if (!saved || !base || saved.cloud !== base.cloud || saved.local !== base.local || !isRecord(saved.workspace)) return undefined
        const remote = base.cloud === base.local ? saved.workspace : saved.remote
        if (isRecord(remote)) return { workspace: saved.workspace, remote }
      } catch { /* a missing snapshot is not proof */ }
      return undefined
    },
    draftsExactlyMatch(owner: string, workspace: unknown) {
      try {
        const expected = timiSyncFingerprintInput(workspace as Record<string, unknown>)
        const name = key(owner) + ':draft'
        const copies = [tab.getItem(name), tab.getItem(name + ':latest'), global.getItem(pendingKey(owner))]
        return copies.every(raw => {
          if (raw === null) return true
          const value = JSON.parse(raw)
          return value && typeof value === 'object' && !Array.isArray(value) && timiSyncFingerprintInput(value) === expected
        })
      } catch { return false }
    },
    acknowledge(owner: string, base: PersonalSyncBase, workspace?: Record<string, unknown>, remote?: Record<string, unknown>) {
      // Persist per-tab baseline first; global ack never authorizes dirty writes.
      const raw = JSON.stringify(base)
      verifyWrite(tab, key(owner), raw)
      verifyWrite(global, key(owner), raw)
      verifyWrite(global, PERSONAL_WORKSPACE_OWNER_KEY, owner)
      // The base snapshot is an optional optimization, not authority to write.
      // Keep space bounded; browser storage exhaustion cannot invalidate a
      // verified CAS acknowledgement.
      try {
        const name = key(owner) + ':base-snapshot'
        const snapshot = workspace && (base.cloud === base.local || remote && equivalentLegacyWorkspace(workspace, remote))
          ? JSON.stringify({ ...base, workspace, ...(base.cloud === base.local ? {} : { remote }) }) : ''
        if (snapshot && snapshot.length <= 1_000_000) verifyWrite(tab, name, snapshot)
        else tab.removeItem(name)
      } catch { /* the live tab can still use its verified in-memory baseline */ }
    },
    blocked(owner: string) { return tab.getItem(key(owner) + ':blocked') === '1' },
    block(owner: string) { verifyWrite(tab, key(owner) + ':blocked', '1') },
    unblock(owner: string) { tab.removeItem(key(owner) + ':blocked') },
    resetPending(owner: string) { return tab.getItem(key(owner) + ':reset') !== null },
    resetBaseline(owner: string) {
      const value = tab.getItem(key(owner) + ':reset')
      return isSyncFingerprint(value) ? value : undefined
    },
    markReset(owner: string) {
      if (tab.getItem(key(owner) + ':reset') !== null) return
      verifyWrite(tab, key(owner) + ':reset', read(tab, key(owner))?.cloud || 'unproven')
    },
    clearReset(owner: string) { tab.removeItem(key(owner) + ':reset') },
    preserveBackup(owner: string, workspace: unknown) {
      return backup(owner, workspace).raw
    },
    quarantine(owner: string, workspace: unknown) {
      const { backupKey } = backup(owner, workspace)
      // Store a pointer, not a second duplicate snapshot. Older recovery
      // copies remain preserved and are never relabeled for a new account.
      if (archives(owner).some(entry => entry.value === backupKey)) return
      verifyWrite(global, key(owner) + ':quarantined:' + crypto.randomUUID(), backupKey)
    },
    archives,
    quarantined(owner: string) {
      return archives(owner).find(item => !item.pending)?.backup
    },
    clearArchives(owner: string, exported: ArchivedDraft[]) {
      for (const item of exported) {
        if (!(item.marker.startsWith(key(owner) + ':pending:') || item.marker.startsWith(key(owner) + ':quarantined:'))) continue
        if (global.getItem(item.marker) === item.value) global.removeItem(item.marker)
      }
    },
    saveDraft(owner: string, workspace: unknown) {
      // Keep immutable original and latest copies separately so a stale tab's
      // storage writes cannot overwrite another tab's preserved draft.
      const raw = JSON.stringify(workspace)
      const draftKey = key(owner) + ':draft'
      const previous = tab.getItem(draftKey)
      if (!previous) verifyWrite(tab, draftKey, raw)
      if (previous !== raw) verifyWrite(tab, draftKey + ':latest', raw)
      // Also survive closing a tab: sessionStorage alone disappears then.
      verifyWrite(global, pendingKey(owner), raw)
    },
    readDraft(owner: string, latest = false): Record<string, unknown> | undefined {
      try { return JSON.parse((latest ? tab.getItem(key(owner) + ':draft:latest') || global.getItem(pendingKey(owner)) : null) || tab.getItem(key(owner) + ':draft') || global.getItem(pendingKey(owner)) || 'null') || undefined }
      catch { return undefined }
    },
    clearDraft(owner: string) {
      tab.removeItem(key(owner) + ':draft')
      tab.removeItem(key(owner) + ':draft:latest')
      global.removeItem(pendingKey(owner))
    },
    restoring(owner: string) { return tab.getItem(key(owner) + ':restoring') === '1' },
    markRestore(owner: string) { verifyWrite(tab, key(owner) + ':restoring', '1') },
    clearRestore(owner: string) { tab.removeItem(key(owner) + ':restoring') },
  }
}

/** A new window can inherit an opener's sessionStorage. An otherwise
 * unnamed browsing context gets its own ID, retained across same-tab reloads.
 * Do not change an application-defined window name. */
export function browserPersonalSyncJournal() {
  const namePrefix = 'cof-personal-sync:'
  let identity: string | undefined
  if (!window.name) window.name = namePrefix + crypto.randomUUID()
  if (window.name.startsWith(namePrefix)) identity = window.name.slice(namePrefix.length)
  return createPersonalSyncJournal(sessionStorage, localStorage, identity)
}

/** Shared and personal draft journals use the same browsing-context identity. */
export function browserSyncContextId(): string {
  return browserPersonalSyncJournal().context()
}

/** Shared-board writes may only originate from a locally verified workspace owner. */
export function browserWorkspaceOwner(): string | null {
  return browserPersonalSyncJournal().owner()
}
