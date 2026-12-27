import { getDatabase } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { exportAiSnapshot, type AiSnapshot } from './aiMemory'
import { TIMI_USER_MEMORY_FIELDS, safeTimiUserFact, type TimiUserMemoryField } from './timiLongTermMemory'
import { isValidUserId, type SyncPayload } from './syncPayload'

export type WorkspaceSnapshot = Omit<SyncPayload, 'userId'>

export type ServerBackupRecord = {
  version: 1 | 2
  exportedAt: string
  workspace: WorkspaceSnapshot
  ai?: AiSnapshot
}

const workspaceKeys = [
  'user',
  'tasks',
  'calendarEvents',
  'branches',
  'rewards',
  'tags',
  'ui',
  'settings',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseWorkspaceSnapshot(value: unknown): WorkspaceSnapshot {
  if (!isRecord(value)) throw new TypeError('Invalid workspace snapshot')

  const workspace: WorkspaceSnapshot = {}
  for (const key of workspaceKeys) {
    const state = value[key]
    if (state === undefined) continue
    if (!isRecord(state)) throw new TypeError(`Invalid ${key} state`)
    workspace[key] = state
  }
  return workspace
}

function parseAiSnapshot(value: unknown): AiSnapshot | undefined {
  if (!isRecord(value)) return undefined
  const chats = Array.isArray(value.chats)
    ? value.chats
        .filter(isRecord)
        .map((chat) => ({
          title: typeof chat.title === 'string' ? chat.title : '',
          messages: Array.isArray(chat.messages)
            ? chat.messages
                .filter(isRecord)
                .map((message) => ({
                  role: typeof message.role === 'string' ? message.role : 'user',
                  text: typeof message.text === 'string' ? message.text : '',
                }))
                .filter((message) => message.text)
            : [],
        }))
    : []
  const memory = Array.isArray(value.memory)
    ? value.memory.filter((fact): fact is string => typeof fact === 'string' && fact.length > 0)
    : []
  const factRows = Array.isArray(value.facts) ? value.facts.filter(isRecord) : []
  const facts: AiSnapshot['facts'] = []
  for (const raw of factRows.slice(0, 7)) {
    if (typeof raw.field !== 'string' || !Object.hasOwn(TIMI_USER_MEMORY_FIELDS, raw.field) ||
        typeof raw.value !== 'string' || !['explicit', 'automatic'].includes(String(raw.source)) ||
        typeof raw.confidence !== 'number' || !Number.isFinite(raw.confidence) || raw.confidence < 0 || raw.confidence > 1 ||
        typeof raw.observedAt !== 'string' || !Number.isFinite(Date.parse(raw.observedAt))) continue
    const field = raw.field as TimiUserMemoryField
    const fact = safeTimiUserFact(field, raw.value)
    if (!fact || facts.some(existing => existing.field === field)) continue
    facts.push({ field, value: fact, source: raw.source as 'explicit' | 'automatic', confidence: raw.confidence, observedAt: new Date(raw.observedAt).toISOString() })
  }
  if (!chats.length && !memory.length && !facts.length) return undefined
  return { chats, memory, facts }
}

export function parseServerBackup(value: unknown): ServerBackupRecord {
  if (!isRecord(value)) throw new TypeError('Invalid backup')
  if (value.version !== 1 && value.version !== 2) throw new TypeError('Unsupported backup version')
  if (typeof value.exportedAt !== 'string' || !value.exportedAt) {
    throw new TypeError('Invalid backup timestamp')
  }
  const ai = parseAiSnapshot(value.ai)
  return {
    version: ai ? 2 : 1,
    exportedAt: value.exportedAt,
    workspace: parseWorkspaceSnapshot(value.workspace),
    ...(ai ? { ai } : {}),
  }
}

async function ensureBackupTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureSchemaOnce('cof_user_backups', async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS cof_user_backups (
        user_id TEXT PRIMARY KEY,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        exported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
  })
}

function countList(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}


export function workspaceSize(workspace: WorkspaceSnapshot): {
  tasks: number
  events: number
  branches: number
} {
  const tasksSlice = workspace.tasks
  const tasks = isRecord(tasksSlice) ? countList(tasksSlice.tasks) : 0
  const calendarEventsSlice = workspace.calendarEvents
  const events = isRecord(calendarEventsSlice)
    ? countList(calendarEventsSlice.events)
    : isRecord(tasksSlice)
      ? countList(tasksSlice.calendarEvents)
      : 0

  const branchesSlice = workspace.branches
  if (!isRecord(branchesSlice)) return { tasks, events, branches: 0 }

  const boards = branchesSlice.boards
  const branches =
    Array.isArray(boards) && boards.length > 0
      ? boards.reduce<number>(
          (total, board) => total + (isRecord(board) ? countList(board.branches) : 0),
          0
        )
      : countList(branchesSlice.branches)

  return { tasks, events, branches }
}


export function workspaceWeight(workspace: WorkspaceSnapshot): number {
  const { tasks, events, branches } = workspaceSize(workspace)
  return tasks + events + branches
}

function isNewerThan(incoming: ServerBackupRecord, existing: ServerBackupRecord): boolean {
  const incomingAt = Date.parse(incoming.exportedAt)
  const existingAt = Date.parse(existing.exportedAt)
  if (!Number.isFinite(incomingAt) || !Number.isFinite(existingAt)) return true
  return incomingAt >= existingAt
}


function keepsStoredCopy(existing: ServerBackupRecord, incoming: ServerBackupRecord): boolean {
  const stored = workspaceSize(existing.workspace)
  const next = workspaceSize(incoming.workspace)
  if (stored.tasks !== next.tasks) return stored.tasks > next.tasks
  if (stored.events !== next.events) return stored.events > next.events
  if (stored.branches !== next.branches) return stored.branches > next.branches
  return !isNewerThan(incoming, existing)
}


const BACKUP_SAVE_ATTEMPTS = 4

async function readStoredBackup(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  userId: string
): Promise<ServerBackupRecord | null> {
  await ensureBackupTable(sql)
  const rows = await sql`
    SELECT payload
    FROM cof_user_backups
    WHERE user_id = ${userId}
      AND EXISTS (SELECT 1 FROM cof_users WHERE id = cof_user_backups.user_id)
    LIMIT 1
  `

  const payload = rows[0]?.payload
  if (!payload) return null

  try {
    return parseServerBackup(payload)
  } catch {
    return null
  }
}

export async function saveUserBackup(userId: string, backup: ServerBackupRecord) {
  if (!isValidUserId(userId)) throw new TypeError('Invalid userId')

  const sql = getDatabase()
  if (!sql) return { persisted: false as const, mode: 'local' as const, backup }

  await ensureBackupTable(sql)

  for (let attempt = 0; attempt < BACKUP_SAVE_ATTEMPTS; attempt += 1) {
    const existing = await readStoredBackup(sql, userId)
    if (existing && keepsStoredCopy(existing, backup)) {
      
      
      return {
        persisted: true as const,
        mode: 'database' as const,
        backup: existing,
        kept: true as const,
      }
    }

    
    
    const written = await sql`
      INSERT INTO cof_user_backups (user_id, payload, exported_at, updated_at)
      SELECT id, ${JSON.stringify(backup)}::jsonb, ${backup.exportedAt}::timestamptz, NOW()
      FROM cof_users WHERE id = ${userId} FOR KEY SHARE
      ON CONFLICT (user_id)
      DO UPDATE SET
        payload = EXCLUDED.payload,
        exported_at = EXCLUDED.exported_at,
        updated_at = NOW()
      WHERE cof_user_backups.payload = ${JSON.stringify(existing)}::jsonb
      RETURNING user_id
    `
    if (written.length > 0) {
      return { persisted: true as const, mode: 'database' as const, backup }
    }
  }

  
  
  return { persisted: false as const, reason: 'write-conflict' as const }
}

/** Read availability without exposing the workspace or exporting AI chat history. */
export async function readUserBackupMetadata(userId: string): Promise<{ exportedAt: string } | null> {
  if (!isValidUserId(userId)) return null
  const sql = getDatabase()
  if (!sql) return null
  const stored = await readStoredBackup(sql, userId)
  return stored ? { exportedAt: stored.exportedAt } : null
}

export async function readUserBackup(userId: string): Promise<ServerBackupRecord | null> {
  if (!isValidUserId(userId)) return null

  const sql = getDatabase()
  if (!sql) return null

  const stored = await readStoredBackup(sql, userId)
  if (!stored) return null

  const ai = await exportAiSnapshot(userId)
  const { ai: _outdatedAi, ...workspaceBackup } = stored
  if (!ai.chats.length && !ai.memory.length && !ai.facts.length) return { ...workspaceBackup, version: 1 }
  return { ...workspaceBackup, version: 2, ai }
}
