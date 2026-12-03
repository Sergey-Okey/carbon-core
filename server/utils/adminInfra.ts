import { readFile, readdir, stat, statfs } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { getDatabase } from './database'

// Сбор данных об инфраструктуре для админки. Секреты здесь не читаются:
// только размеры, отметки времени и факты о процессе.

export type DeployInfo = { ok: boolean; line: string | null }

export type DiskInfo = { totalGb: number; freeGb: number; usedPercent: number | null }

export type BackupInfo = {
  dir: string
  count: number
  latest: { name: string; sizeMb: number; at: string } | null
}

export type TableSize = { name: string; rows: number; mb: number }

export type DatabaseInfo = {
  totalMb: number
  tables: TableSize[]
}

const DEPLOY_LOG_PATH = () => String(process.env.DEPLOY_LOG_PATH || '/var/log/cof-board-deploy.log')
const BACKUP_DIR = () => String(process.env.BACKUP_DIR || '/var/backups/cof-board')

export async function readDeployInfo(): Promise<DeployInfo> {
  try {
    const path = DEPLOY_LOG_PATH()
    const content = await readFile(path, 'utf8')
    const lines = content.split(/\r?\n/).filter(Boolean)
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      if (lines[index].includes('Deploy OK')) return { ok: true, line: lines[index] }
    }
    return { ok: false, line: lines.at(-1) || null }
  } catch {
    return { ok: false, line: null }
  }
}

export async function readDisk(): Promise<DiskInfo | null> {
  try {
    const stats = await statfs('/')
    const total = Number(stats.blocks) * Number(stats.bsize)
    const free = Number(stats.bfree) * Number(stats.bsize)
    return {
      totalGb: Math.round((total / 1024 ** 3) * 10) / 10,
      freeGb: Math.round((free / 1024 ** 3) * 10) / 10,
      usedPercent: total ? Math.round(((total - free) / total) * 100) : null,
    }
  } catch {
    return null
  }
}

export async function readBackups(): Promise<BackupInfo | null> {
  const dir = BACKUP_DIR()
  try {
    const files = (await readdir(dir)).filter((name) => name.endsWith('.sql') || name.endsWith('.gz'))
    if (!files.length) return { dir, count: 0, latest: null }
    const stamped = await Promise.all(
      files.map(async (name) => {
        const info = await stat(join(dir, name)).catch(() => null)
        return info ? { name, size: info.size, at: info.mtimeMs } : null
      })
    )
    const kept = stamped.filter((item): item is { name: string; size: number; at: number } => item !== null)
    kept.sort((a, b) => b.at - a.at)
    const newest = kept[0]
    return {
      dir,
      count: files.length,
      latest: newest
        ? {
            name: newest.name,
            sizeMb: Math.round((newest.size / 1024 ** 2) * 10) / 10,
            at: new Date(newest.at).toISOString(),
          }
        : null,
    }
  } catch {
    return null
  }
}

export async function readDatabaseInfo(limit = 8): Promise<DatabaseInfo | null> {
  const sql = getDatabase()
  if (!sql) return null
  try {
    const totalRows = (await sql`
      SELECT pg_database_size(current_database()) AS bytes
    `) as Array<{ bytes: string | number }>
    const tableRows = (await sql`
      SELECT c.relname AS name,
             pg_total_relation_size(c.oid) AS bytes,
             GREATEST(c.reltuples, 0)::bigint AS rows
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname LIKE 'cof\\_%'
      ORDER BY pg_total_relation_size(c.oid) DESC
      LIMIT ${limit}
    `) as Array<{ name: string; bytes: string | number; rows: string | number }>

    return {
      totalMb: Math.round((Number(totalRows[0]?.bytes ?? 0) / 1024 ** 2) * 10) / 10,
      tables: tableRows.map((row) => ({
        name: String(row.name),
        rows: Math.max(0, Math.trunc(Number(row.rows ?? 0))),
        mb: Math.round((Number(row.bytes ?? 0) / 1024 ** 2) * 10) / 10,
      })),
    }
  } catch {
    return null
  }
}

export function processSnapshot() {
  const memory = process.memoryUsage()
  const load = os.loadavg()
  return {
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    pid: process.pid,
    memoryRssMb: Math.round((memory.rss / 1024 ** 2) * 10) / 10,
    memoryHeapMb: Math.round((memory.heapUsed / 1024 ** 2) * 10) / 10,
    loadavg: load.map((value) => Math.round(value * 100) / 100),
    cpuCount: os.cpus().length,
    systemFreeGb: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
    systemTotalGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    time: new Date().toISOString(),
  }
}