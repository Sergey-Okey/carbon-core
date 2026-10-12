import { getDatabase } from './database'
import { isValidUserId, type SyncPayload } from './syncPayload'

export type WorkspaceSnapshot = Omit<SyncPayload, 'userId'>

export type ServerBackupRecord = {
  version: 1
  exportedAt: string
  workspace: WorkspaceSnapshot
}

const workspaceKeys = [
  'user',
  'tasks',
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

export function parseServerBackup(value: unknown): ServerBackupRecord {
  if (!isRecord(value)) throw new TypeError('Invalid backup')
  if (value.version !== 1) throw new TypeError('Unsupported backup version')
  if (typeof value.exportedAt !== 'string' || !value.exportedAt) {
    throw new TypeError('Invalid backup timestamp')
  }
  return {
    version: 1,
    exportedAt: value.exportedAt,
    workspace: parseWorkspaceSnapshot(value.workspace),
  }
}

async function ensureBackupTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS cof_user_backups (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      exported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
}

function countList(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

/**
 * Полнота копии: сколько задач и веток она несёт. Верхнеуровневый `branches` —
 * зеркало активной доски, поэтому при непустых boards считаем только их, иначе
 * одна и та же доска посчиталась бы дважды.
 */
export function workspaceSize(workspace: WorkspaceSnapshot): { tasks: number; branches: number } {
  const tasksSlice = workspace.tasks
  const tasks = isRecord(tasksSlice) ? countList(tasksSlice.tasks) : 0

  const branchesSlice = workspace.branches
  if (!isRecord(branchesSlice)) return { tasks, branches: 0 }

  const boards = branchesSlice.boards
  const branches =
    Array.isArray(boards) && boards.length > 0
      ? boards.reduce<number>(
          (total, board) => total + (isRecord(board) ? countList(board.branches) : 0),
          0
        )
      : countList(branchesSlice.branches)

  return { tasks, branches }
}

/** Сумма задач и веток — грубая мера объёма для отчётов и диагностики. */
export function workspaceWeight(workspace: WorkspaceSnapshot): number {
  const { tasks, branches } = workspaceSize(workspace)
  return tasks + branches
}

function isNewerThan(incoming: ServerBackupRecord, existing: ServerBackupRecord): boolean {
  const incomingAt = Date.parse(incoming.exportedAt)
  const existingAt = Date.parse(existing.exportedAt)
  if (!Number.isFinite(incomingAt) || !Number.isFinite(existingAt)) return true
  return incomingAt >= existingAt
}

/**
 * Копия не должна мельчать: серия удалений иначе оставляет в бэкапе состояние
 * «на один шаг назад» и ручной откат перестаёт спасать.
 *
 * Сравниваем лексикографически: сначала задачи, при равенстве ветки, при
 * равенстве — время. Задачи важнее осознанно: их больше, они мельче, и
 * восстановления именно их ждёт пользователь. Сумма тут не годится: 17 задач
 * с 3 ветками и 11 задач с 9 ветками весят одинаково, а первое полнее.
 */
function keepsStoredCopy(existing: ServerBackupRecord, incoming: ServerBackupRecord): boolean {
  const stored = workspaceSize(existing.workspace)
  const next = workspaceSize(incoming.workspace)
  if (stored.tasks !== next.tasks) return stored.tasks > next.tasks
  if (stored.branches !== next.branches) return stored.branches > next.branches
  return !isNewerThan(incoming, existing)
}

/** Пара попыток на случай, если копию переписали между нашим чтением и записью. */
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
      // Лежащая копия полнее — оставляем её, чтобы бэкап не деградировал. Для
      // вызывающего копия на месте, поэтому persisted остаётся true.
      return {
        persisted: true as const,
        mode: 'database' as const,
        backup: existing,
        kept: true as const,
      }
    }

    // Compare-and-swap по содержимому: пишем только если строка всё ещё та,
    // которую мы сравнили. Иначе более полную копию затёрла бы гонка.
    const written = await sql`
      INSERT INTO cof_user_backups (user_id, payload, exported_at, updated_at)
      VALUES (
        ${userId},
        ${JSON.stringify(backup)}::jsonb,
        ${backup.exportedAt}::timestamptz,
        NOW()
      )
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

  // Копию переписывают быстрее, чем мы успеваем сравнить: не пишем по устаревшему
  // сравнению, пусть вызывающий повторит позже.
  return { persisted: false as const, reason: 'write-conflict' as const }
}

export async function readUserBackup(userId: string): Promise<ServerBackupRecord | null> {
  if (!isValidUserId(userId)) return null

  const sql = getDatabase()
  if (!sql) return null

  return readStoredBackup(sql, userId)
}
