import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const flat = async (relativePath) => (await read(relativePath)).replace(/\s+/g, ' ')

/**
 * Скрипты обслуживания базы: ежедневный бэкап и укрепление PostgreSQL.
 * Они работают на проде от root, поэтому проверяем именно защитные проверки:
 * без них скрипт либо оставит систему без копий, либо отрежет приложение от базы.
 */

test('database dumper keeps its safety rails', async () => {
  const script = await flat('deploy/backup-db.sh')

  assert.match(script, /set -euo pipefail/)
  assert.match(script, /EUID.*-ne 0/)
  // Два запуска не должны накладываться друг на друга.
  assert.match(script, /flock -n 9/)
  // Дамп в кастомном формате, сжатый, без владельцев — восстановление на чистом сервере.
  assert.match(script, /"\$PG_DUMP" --format=custom --compress=9 --no-owner --no-privileges -d "\$BACKUP_DB"/)
  // Роли отдельным файлом: без них на новом сервере не будет роли cof.
  assert.match(script, /pg_dumpall --globals-only/)
  // Без проверки целостности бэкап — лотерея.
  assert.match(script, /"\$PG_RESTORE" --list "\$DUMP"/)
  assert.match(script, /Проверка pg_restore --list не прошла[\s\S]*?rm -f "\$DUMP"[\s\S]*?exit 1/)
  // Права на файлы с данными.
  assert.match(script, /chmod 600 "\$DUMP"/)
  assert.match(script, /chmod 600 "\$GLOBALS"/)
  // Порог свободного места: дамп не должен добить диск.
  assert.match(script, /BACKUP_MIN_FREE_MB/)
  assert.match(script, /Мало места[\s\S]*?exit 1/)
  // Ротация по возрасту и по объёму каталога.
  assert.match(script, /BACKUP_KEEP_DAYS/)
  assert.match(script, /BACKUP_MAX_TOTAL_MB/)
  assert.match(script, /prune_by_size/)
  // Выгрузка наружу: провал — код 2, локальная копия остаётся.
  assert.match(script, /BACKUP_UPLOAD_CMD/)
  assert.match(script, /Локальный бэкап оставлен на месте/)
  // Настройки могли отредактировать с Windows: CRLF в конце значения ломает команду
  // выгрузки («directory not found»), поэтому \r вычищается при чтении.
  assert.match(script, /grep -q \$\'\\r\' "\$DEFAULTS_FILE"/)
  assert.match(script, /sed \'s\/\\r\$\/\/\' "\$DEFAULTS_FILE" > "\$COF_DEFAULTS_TMP"/)
  // Честное предупреждение, когда копия лежит на том же диске.
  assert.match(script, /выгрузки наружу нет, бэкап лежит только на этом же диске/)
  // Незавершённый дамп убирается по trap.
  assert.match(script, /trap cleanup EXIT/)
})

test('backup installer wires cron and verifies the first dump', async () => {
  const script = await flat('deploy/install-db-backup.sh')

  assert.match(script, /set -euo pipefail/)
  assert.match(script, /--uninstall/)
  // Бинарь в /usr/local/bin: деплой пересобирает приложение, cron не должен от него зависеть.
  assert.match(script, /BIN_PATH="\/usr\/local\/bin\/cof-db-backup"/)
  // Установка сломанного скрипта в cron недопустима.
  assert.match(script, /bash -n "\$TMP_SCRIPT"/)
  assert.match(script, /синтаксическая ошибка[\s\S]*?exit 1/)
  // MAILTO пуст: отчёт идёт в лог, а не в почту root.
  assert.match(script, /MAILTO=""/)
  assert.match(script, /20 3 \* \* \* root \/usr\/local\/bin\/cof-db-backup/)
  // Первый бэкап сразу и проверка, что файл появился.
  assert.match(script, /"\$BIN_PATH" \|\| BACKUP_RC=\$?/)
  assert.match(script, /нет ни одного дампа/)
  // Настройки не перетираются при повторной установке.
  assert.match(script, /уже есть — не трогаю, правь его/)
})

test('postgres hardening refuses to break the application connection', async () => {
  const script = await flat('deploy/postgres/harden-postgres.sh')

  assert.match(script, /set -euo pipefail/)
  // Версия кластера не захардкожена, а определяется на месте.
  assert.match(script, /pg_lsclusters/)
  assert.match(script, /COF_PG_CLUSTER_DIR/)
  // Удалять мёртвые md5-строки можно только если общие scram-правила выше.
  assert.match(script, /MISS_LOCAL/)
  assert.match(script, /MISS_V4/)
  assert.match(script, /Удалять нельзя — приложение может потерять доступ к базе/)
  // Логирование: ddl и медленные запросы, но не all (иначе лог распухнет).
  assert.match(script, /log_statement = 'ddl'/)
  assert.doesNotMatch(script, /log_statement = 'all'/)
  assert.match(script, /log_min_duration_statement = 1000/)
  assert.match(script, /log_line_prefix = '%m \[%p\] %h %q%u@%d '/)
  // Идемпотентность блока.
  assert.match(script, /cof-managed logging/)
  assert.match(script, /strip_block/)
  // Только reload: restart разорвал бы живые соединения приложения.
  // Проверяем по сырому тексту и не заходим в комментарии: `# именно reload,
  // не restart` стоит в той же строке, что и рабочая команда.
  const raw = await read('deploy/postgres/harden-postgres.sh')
  assert.match(raw, /pg_ctlcluster "\$PG_VER" "\$PG_CLUSTER" reload/)
  assert.doesNotMatch(raw, /(pg_ctlcluster|systemctl)[^\n#]*restart/)
  // Диагностика не должна ронять уже применённые правки: ERR-trap в bash
  // срабатывает даже при set +e, поэтому его снимают на время проверки.
  assert.match(script, /trap - ERR/)
  assert.match(script, /trap on_err ERR/)
  // На Debian конфиг лежит в /etc, без явного config_file postgres -C падает.
  assert.match(script, /-c "config_file=\$PG_CONF"/)
  // Откат при неудаче и бэкап с инструкцией.
  assert.match(script, /rollback_configs/)
  assert.match(script, /ROLLBACK\.txt/)
  assert.match(script, /show log_connections/)
  assert.match(script, /health/)
})

test('deploy docs describe backups and Postgres logging', async () => {
  const readme = await read('deploy/README.md')
  assert.match(readme, /## Защита от нагрузки и атак/)
  assert.match(readme, /## Резервные копии базы/)
  assert.match(readme, /## Журналирование и доступ к PostgreSQL/)
  assert.match(readme, /install-db-backup\.sh/)

  const pgReadme = await read('deploy/postgres/README.md')
  assert.match(pgReadme, /harden-postgres\.sh/)
  assert.match(pgReadme, /reload/)
})

test('Google Drive upload is documented with its traps', async () => {
  const readme = await read('deploy/README.md')

  assert.match(readme, /### Выгрузка на Google Drive/)
  assert.match(readme, /gdrive:cof-db-backups/)
  assert.match(readme, /rclone delete --min-age 60d --rmdirs=false/)
  // Повторная авторизация без браузера на сервере — через туннель к 53682.
  assert.match(readme, /-L 53682:127\.0\.0\.1:53682/)
  assert.match(readme, /rclone authorize "drive" --auth-no-open-browser/)
  assert.match(readme, /myaccount\.google\.com\/permissions/)
  // Ловушка, на которой мы уже спотыкались: CRLF в файле настроек.
  assert.match(readme, /CRLF в файле настроек/)
  // И честная оговорка про широту доступа.
  assert.match(readme, /drive\.file/)
})
