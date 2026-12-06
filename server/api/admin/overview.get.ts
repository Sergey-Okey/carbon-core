import { setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
import { adminDataCounts, databaseLatencyMs } from '../../utils/adminStorage'
import { readBackups, readDatabaseInfo, readDeployInfo, readDisk, processSnapshot } from '../../utils/adminInfra'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { isDatabaseConfigured } from '../../utils/database'
import { isMailConfigured } from '../../utils/smtp'
import { isTurnstileConfigured } from '../../utils/turnstile'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const deploy = await readDeployInfo()
  const disk = await readDisk()
  const backups = await readBackups()
  const database = await readDatabaseInfo(6)
  const latency = await databaseLatencyMs()
  const counts = await adminDataCounts()
  const snapshot = processSnapshot()

  return {
    server: {
      ok: latency !== null,
      uptimeSeconds: snapshot.uptimeSeconds,
      node: snapshot.node,
      platform: snapshot.platform,
      pid: snapshot.pid,
      memoryRssMb: snapshot.memoryRssMb,
      memoryHeapMb: snapshot.memoryHeapMb,
      databaseConfigured: isDatabaseConfigured(),
      authConfigured: isAuthDatabaseConfigured(),
      databaseLatencyMs: latency,
      deploy,
      disk,
      time: snapshot.time,
    },
    infrastructure: {
      process: {
        loadavg: snapshot.loadavg,
        cpuCount: snapshot.cpuCount,
        systemFreeGb: snapshot.systemFreeGb,
        systemTotalGb: snapshot.systemTotalGb,
      },
      backups,
      database,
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
      mailConfigured: isMailConfigured(),
      turnstileConfigured: isTurnstileConfigured(),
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