import { readFile, statfs } from 'node:fs/promises'
import { setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
import { adminDataCounts, databaseLatencyMs } from '../../utils/adminStorage'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { isDatabaseConfigured } from '../../utils/database'

type DeployInfo = { ok: boolean; line: string | null }

async function readDeployInfo(): Promise<DeployInfo> {
  try {
    const path = String(process.env.DEPLOY_LOG_PATH || '/var/log/cof-board-deploy.log')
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

async function readDisk() {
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

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const memory = process.memoryUsage()
  const deploy = await readDeployInfo()
  const disk = await readDisk()
  const latency = await databaseLatencyMs()
  const counts = await adminDataCounts()

  return {
    server: {
      ok: latency !== null,
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      pid: process.pid,
      memoryRssMb: Math.round((memory.rss / 1024 ** 2) * 10) / 10,
      memoryHeapMb: Math.round((memory.heapUsed / 1024 ** 2) * 10) / 10,
      databaseConfigured: isDatabaseConfigured(),
      authConfigured: isAuthDatabaseConfigured(),
      databaseLatencyMs: latency,
      deploy,
      disk,
      time: new Date().toISOString(),
    },
    counts,
    settings: {
      siteUrl: useRuntimeConfig().public.webAppUrl,
      version: String(process.env.npm_package_version || '1.0.0'),
      database: isDatabaseConfigured(),
      auth: isAuthDatabaseConfigured(),
      setupTokenConfigured: Boolean(process.env.ADMIN_SETUP_TOKEN),
      aiConfigured: Boolean(process.env.AI_API_KEY || process.env.DEEPSEEK_API_KEY),
      pushConfigured: Boolean(
        process.env.NUXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY,
      ),
      backupConfigured: Boolean(process.env.BACKUP_ENABLED),
    },
    runbook: [
      {
        title: 'Где лежат секреты',
        text: 'Пароли и ключи не показываются в панели намеренно. Они лежат в файле .env на сервере и в вашем менеджере паролей. В веб-админку секреты не попадают, чтобы утечка одного пароля не открыла сервер и базу.',
      },
      {
        title: 'Как зайти на сервер',
        text: 'Через SSH под пользователем ubuntuuser ключом с вашего компьютера. Ключ и адрес храните отдельно от этой страницы. Не отправляйте ключ в чат и не копируйте в панель.',
      },
      {
        title: 'Как выкатить обновление',
        text: 'Закоммитить изменения в ветку stable и запушить. Вебхук деплоит сам. Успех — строка Deploy OK в /var/log/cof-board-deploy.log; её статус виден сверху.',
      },
      {
        title: 'База данных',
        text: 'PostgreSQL. Строка подключения — в .env на сервере. Резервные копии — через BACKUP_ENABLED/pg_dump по расписанию. Пароль базы не хранится в коде и не выводится здесь.',
      },
      {
        title: 'Если что-то сломалось',
        text: '1) Проверьте статус и последний деплой сверху. 2) Посмотрите логи сервиса на сервере. 3) Откатитесь на предыдущий коммит в stable и запушьте. 4) Если база — восстановите последнюю копию и проверьте соединение.',
      },
      {
        title: 'Ротация ключей',
        text: 'Смените ключ в .env на сервере, перезапустите сервис, проверьте вход. Старые ключи удалите из менеджера паролей и из истории переписки.',
      },
    ],
  }
})
