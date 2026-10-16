import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const flat = async (relativePath) => (await read(relativePath)).replace(/\s+/g, ' ')



test('database dumper keeps its safety rails', async () => {
  const script = await flat('deploy/backup-db.sh')

  assert.match(script, /set -euo pipefail/)
  assert.match(script, /EUID.*-ne 0/)

  assert.match(script, /flock -n 9/)

  assert.match(script, /"\$PG_DUMP" --format=custom --compress=9 --no-owner --no-privileges -d "\$BACKUP_DB"/)

  assert.match(script, /pg_dumpall --globals-only/)

  assert.match(script, /"\$PG_RESTORE" --list "\$DUMP"/)
  assert.match(script, /Проверка pg_restore --list не прошла[\s\S]*?rm -f "\$DUMP"[\s\S]*?exit 1/)

  assert.match(script, /chmod 600 "\$DUMP"/)
  assert.match(script, /chmod 600 "\$GLOBALS"/)

  assert.match(script, /BACKUP_MIN_FREE_MB/)
  assert.match(script, /Мало места[\s\S]*?exit 1/)

  assert.match(script, /BACKUP_KEEP_DAYS/)
  assert.match(script, /BACKUP_MAX_TOTAL_MB/)
  assert.match(script, /prune_by_size/)

  assert.match(script, /BACKUP_UPLOAD_CMD/)
  assert.match(script, /Локальный бэкап оставлен на месте/)


  assert.match(script, /grep -q \$\'\\r\' "\$DEFAULTS_FILE"/)
  assert.match(script, /sed \'s\/\\r\$\/\/\' "\$DEFAULTS_FILE" > "\$COF_DEFAULTS_TMP"/)
  assert.match(script, /выгрузки наружу нет, бэкап лежит только на этом же диске/)
  assert.match(script, /trap cleanup EXIT/)
})

test('backup installer wires cron and verifies the first dump', async () => {
  const script = await flat('deploy/install-db-backup.sh')

  assert.match(script, /set -euo pipefail/)
  assert.match(script, /--uninstall/)
  assert.match(script, /BIN_PATH="\/usr\/local\/bin\/cof-db-backup"/)
  assert.match(script, /bash -n "\$TMP_SCRIPT"/)
  assert.match(script, /синтаксическая ошибка[\s\S]*?exit 1/)
  assert.match(script, /MAILTO=""/)
  assert.match(script, /20 3 \* \* \* root \/usr\/local\/bin\/cof-db-backup/)
  assert.match(script, /"\$BIN_PATH" \|\| BACKUP_RC=\$?/)
  assert.match(script, /нет ни одного дампа/)
  assert.match(script, /уже есть — не трогаю, правь его/)
})

test('postgres hardening refuses to break the application connection', async () => {
  const script = await flat('deploy/postgres/harden-postgres.sh')

  assert.match(script, /set -euo pipefail/)
  assert.match(script, /pg_lsclusters/)
  assert.match(script, /COF_PG_CLUSTER_DIR/)
  assert.match(script, /MISS_LOCAL/)
  assert.match(script, /MISS_V4/)
  assert.match(script, /Удалять нельзя — приложение может потерять доступ к базе/)
  assert.match(script, /log_statement = 'ddl'/)
  assert.doesNotMatch(script, /log_statement = 'all'/)
  assert.match(script, /log_min_duration_statement = 1000/)
  assert.match(script, /log_line_prefix = '%m \[%p\] %h %q%u@%d '/)
  assert.match(script, /cof-managed logging/)
  assert.match(script, /strip_block/)
  const raw = await read('deploy/postgres/harden-postgres.sh')
  assert.match(raw, /pg_ctlcluster "\$PG_VER" "\$PG_CLUSTER" reload/)
  assert.doesNotMatch(raw, /(pg_ctlcluster|systemctl)[^\n#]*restart/)
  assert.match(script, /trap - ERR/)
  assert.match(script, /trap on_err ERR/)
  assert.match(script, /-c "config_file=\$PG_CONF"/)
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
  assert.match(readme, /-L 53682:127\.0\.0\.1:53682/)
  assert.match(readme, /rclone authorize "drive" --auth-no-open-browser/)
  assert.match(readme, /myaccount\.google\.com\/permissions/)
  assert.match(readme, /CRLF в файле настроек/)
  assert.match(readme, /drive\.file/)
})
