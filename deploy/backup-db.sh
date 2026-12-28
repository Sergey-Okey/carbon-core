#!/usr/bin/env bash
# Бэкап базы cof (PostgreSQL 16 на этом же VPS).
#
# Ставится установщиком deploy/install-db-backup.sh как /usr/local/bin/cof-db-backup
# и запускается из /etc/cron.d/cof-db-backup от root раз в сутки в 03:20.
#
# Что делает по шагам:
#   1. lock — два запуска не наложатся друг на друга;
#   2. проверяет свободное место в каталоге бэкапов;
#   3. pg_dump --format=custom --compress=9 --no-owner --no-privileges -d cof
#      в BACKUP_DIR/cof-<YYYY-mm-dd-HHMMSS>.dump (владелец root, права 600);
#   4. pg_dumpall --globals-only → globals-<таймстамп>.sql — роли и их пароли.
#      Без этого файла восстановление на чистом сервере неполное;
#   5. проверка TOC и полная декомпрессия архива без подключения к БД;
#      при ошибке файл удаляется;
#   6. выгрузка наружу, если задан BACKUP_UPLOAD_CMD;
#   7. только после полного успешного бэкапа (и настроенной выгрузки):
#      ротация по возрасту (BACKUP_KEEP_DAYS) и потолок объёма каталога
#      (BACKUP_MAX_TOTAL_MB).
#
# Коды выхода:
#   0 — всё хорошо;
#   1 — проблема с местом, каталогом, дампом или ролями;
#   2 — локальный бэкап снят и проверен, но выгрузка наружу не прошла.
#
# Настройки читаются из /etc/default/cof-db-backup (шаблон ставит установщик).
# Разово прогнать с другими значениями, не трогая файл настроек:
#   sudo COF_DB_BACKUP_DEFAULTS=/dev/null BACKUP_DIR=/tmp/cof-test bash deploy/backup-db.sh
# Пароль базы не нужен: всё идёт через unix-сокет под ролью postgres.
#
# ── ВОССТАНОВЛЕНИЕ ────────────────────────────────────────────────────────────
# Подробности — в deploy/README.md, раздел «Резервные копии базы». Коротко.
#
# Живой сервер, база на месте, надо вернуть данные:
#   sudo systemctl stop cof-board
#   sudo -u postgres pg_restore --clean --if-exists --no-owner --no-privileges -d cof /var/backups/cof/cof-<таймстамп>.dump
#   sudo systemctl start cof-board
#
# Чистый сервер, базы и ролей нет — сначала роли, потом база, потом данные:
#   sudo -u postgres psql -d postgres -f /var/backups/cof/globals-<таймстамп>.sql
#   sudo -u postgres createdb -O cof cof
#   sudo -u postgres pg_restore --no-owner --no-privileges -d cof /var/backups/cof/cof-<таймстамп>.dump
#   sudo systemctl start cof-board
#
# Приложение на старте само создаёт недостающие таблицы (ensureSchema,
# server/plugins/00-ensure-schema.ts), но это только схема: строки вернёт лишь
# дамп. Ошибки вида «role already exists» при заливке globals на живом сервере —
# норма, роли там уже есть.

grep -q $'\r' "$0" 2>/dev/null && { COF_T="$(mktemp)"; sed 's/\r$//' "$0" >"$COF_T"; echo "В $0 нашлись CRLF — перезапускаю нормализованную копию $COF_T"; exec bash "$COF_T" "$@" ; } # CRLF-страховка

set -euo pipefail
# Protect new dump/roles/temp files from the moment of creation.
umask 077

if [[ "${EUID}" -ne 0 ]]; then
  echo "Запусти от root: sudo $0" >&2
  exit 1
fi

DEFAULTS_FILE="${COF_DB_BACKUP_DEFAULTS:-/etc/default/cof-db-backup}"
if [[ -r "$DEFAULTS_FILE" ]]; then
  # Файл настроек легко отредактировать с Windows и получить CRLF: тогда в конец
  # каждого значения попадёт \r, и BACKUP_UPLOAD_CMD сломается на «directory not
  # found» или syntax error, а бэкап будет считаться неудачным. Читаем
  # нормализованную копию, чтобы переводы строк не решали судьбу выгрузки.
  if grep -q $'\r' "$DEFAULTS_FILE" 2>/dev/null; then
    COF_DEFAULTS_TMP="$(mktemp)"
    sed 's/\r$//' "$DEFAULTS_FILE" > "$COF_DEFAULTS_TMP"
    # shellcheck source=/dev/null
    . "$COF_DEFAULTS_TMP"
    rm -f "$COF_DEFAULTS_TMP"
  else
    # shellcheck source=/dev/null
    . "$DEFAULTS_FILE"
  fi
fi

: "${BACKUP_DB:=cof}"
: "${BACKUP_DIR:=/var/backups/cof}"
: "${BACKUP_KEEP_DAYS:=14}"
: "${BACKUP_MAX_TOTAL_MB:=2048}"
: "${BACKUP_MIN_FREE_MB:=500}"
: "${BACKUP_LOG:=/var/log/cof-db-backup.log}"
: "${BACKUP_UPLOAD_CMD:=}"
: "${BACKUP_LOCK:=/run/lock/cof-db-backup.lock}"

# ── Лог ───────────────────────────────────────────────────────────────────────
# Пишем и в файл, и на stdout: cron с MAILTO="" вывод выбросит, а руками видно.
# Все строки через printf — в логе не появится \r от Windows-чекаута.
LOG_READY=0
mkdir -p "$(dirname "$BACKUP_LOG")" 2>/dev/null || true
if : >>"$BACKUP_LOG" 2>/dev/null; then
  LOG_READY=1
fi

log() {
  local msg
  msg="$(date '+%F %T') $*"
  if [[ "$LOG_READY" -eq 1 ]]; then
    printf '%s\n' "$msg" >>"$BACKUP_LOG"
  fi
  printf '%s\n' "$msg"
  return 0
}

warn() {
  log "ПРЕДУПРЕЖДЕНИЕ: $*" >&2
  return 0
}

fail() {
  log "ОШИБКА: $*" >&2
  return 0
}

if [[ "$LOG_READY" -eq 0 ]]; then
  echo "Не могу писать в $BACKUP_LOG — пишу только на экран" >&2
else
  log "=== бэкап базы $BACKUP_DB начат ($(date '+%F %T')) ==="
fi

# ── Проверка настроек ─────────────────────────────────────────────────────────
if [[ ! "$BACKUP_KEEP_DAYS" =~ ^[0-9]+$ ]]; then
  warn "BACKUP_KEEP_DAYS='$BACKUP_KEEP_DAYS' не число — беру 14"
  BACKUP_KEEP_DAYS=14
fi
if [[ ! "$BACKUP_MAX_TOTAL_MB" =~ ^[0-9]+$ ]]; then
  warn "BACKUP_MAX_TOTAL_MB='$BACKUP_MAX_TOTAL_MB' не число — беру 2048"
  BACKUP_MAX_TOTAL_MB=2048
fi
if [[ ! "$BACKUP_MIN_FREE_MB" =~ ^[0-9]+$ ]]; then
  warn "BACKUP_MIN_FREE_MB='$BACKUP_MIN_FREE_MB' не число — беру 500"
  BACKUP_MIN_FREE_MB=500
fi
if [[ -z "$BACKUP_DIR" || "$BACKUP_DIR" != /* ]]; then
  fail "BACKUP_DIR='$BACKUP_DIR' — нужен абсолютный путь"
  exit 1
fi
if [[ -z "$BACKUP_DB" ]]; then
  fail "BACKUP_DB пустой — не знаю, какую базу выгружать"
  exit 1
fi

PG_DUMP="$(command -v pg_dump || true)"
PG_DUMPALL="$(command -v pg_dumpall || true)"
PG_RESTORE="$(command -v pg_restore || true)"
if [[ -z "$PG_DUMP" || -z "$PG_DUMPALL" || -z "$PG_RESTORE" ]]; then
  fail "Не нашёл pg_dump/pg_dumpall/pg_restore в PATH ($PATH). Поставь postgresql-client-16."
  exit 1
fi

# ── Каталог ───────────────────────────────────────────────────────────────────
DIR_IS_NEW=0
if [[ ! -d "$BACKUP_DIR" ]]; then
  DIR_IS_NEW=1
fi
if ! mkdir -p "$BACKUP_DIR"; then
  fail "Не могу создать каталог бэкапов $BACKUP_DIR — проверь права и что диск не в read-only"
  exit 1
fi
if [[ "$DIR_IS_NEW" -eq 1 ]]; then
  chmod 700 "$BACKUP_DIR"
  log "Создан каталог бэкапов $BACKUP_DIR (права 700)"
fi

STAMP="$(date '+%Y-%m-%d-%H%M%S')"
DUMP="$BACKUP_DIR/cof-$STAMP.dump"
GLOBALS="$BACKUP_DIR/globals-$STAMP.sql"

# ── Lock ──────────────────────────────────────────────────────────────────────
# flock держит один и тот же дескриптор до конца процесса: наложение невозможно.
PID_FILE=""
mkdir -p "$(dirname "$BACKUP_LOCK")" 2>/dev/null || true
if command -v flock >/dev/null 2>&1; then
  exec 9>"$BACKUP_LOCK"
  if ! flock -n 9; then
    log "Бэкап уже идёт (занят $BACKUP_LOCK) — выхожу, ничего не делаю"
    exit 0
  fi
else
  # На Ubuntu flock есть всегда, это на случай урезанного образа.
  PID_FILE="$BACKUP_LOCK.pid"
  if [[ -f "$PID_FILE" ]]; then
    RUNNING_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$RUNNING_PID" ]] && kill -0 "$RUNNING_PID" 2>/dev/null; then
      log "Бэкап уже идёт (pid $RUNNING_PID) — выхожу, ничего не делаю"
      exit 0
    fi
  fi
  printf '%s\n' "$$" >"$PID_FILE"
fi

# Флаги для trap: подтверждённые файлы не удаляем, недоделанные — убираем.
DUMP_OK=0
GLOBALS_OK=0
RC=0

cleanup() {
  if [[ "$DUMP_OK" -eq 0 && -f "$DUMP" ]]; then
    rm -f "$DUMP"
    log "Незавершённый дамп удалён: $DUMP"
  fi
  if [[ "$GLOBALS_OK" -eq 0 && -n "$GLOBALS" && -f "$GLOBALS" ]]; then
    rm -f "$GLOBALS"
    log "Незавершённый файл ролей удалён: $GLOBALS"
  fi
  if [[ -n "$PID_FILE" ]]; then
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT

# ── Место на диске ────────────────────────────────────────────────────────────
FREE_MB="$(df -Pm "$BACKUP_DIR" | awk 'NR==2 {print $4}' || true)"
if [[ "$FREE_MB" =~ ^[0-9]+$ ]]; then
  log "Свободно в $BACKUP_DIR: ${FREE_MB} МБ (порог ${BACKUP_MIN_FREE_MB} МБ)"
  if (( FREE_MB < BACKUP_MIN_FREE_MB )); then
    fail "Мало места: ${FREE_MB} МБ меньше порога ${BACKUP_MIN_FREE_MB} МБ. Дамп не начинаю, старые копии не трогаю."
    exit 1
  fi
else
  warn "Не смог определить свободное место в $BACKUP_DIR — продолжаю без проверки"
fi

# ── Дамп ──────────────────────────────────────────────────────────────────────
log "pg_dump → $DUMP"
DUMP_START="$(date '+%s')"
if ! sudo -u postgres "$PG_DUMP" --format=custom --compress=9 --no-owner --no-privileges -d "$BACKUP_DB" >"$DUMP"; then
  fail "pg_dump упал: база $BACKUP_DB не выгружена (подробности — в логе PostgreSQL)"
  exit 1
fi
if [[ ! -s "$DUMP" ]]; then
  fail "pg_dump отдал пустой файл — база не выгружена"
  exit 1
fi

# ── Проверка целостности ──────────────────────────────────────────────────────
# Listing validates the archive TOC only. Generate the complete SQL output to
# /dev/null to read every archived data section. No --dbname: never execute SQL
# or connect to a server in this integrity check. Treat it as decoding, not a
# substitute for periodic isolated restore drills and off-site checksums.
verify_dump() {
  if ! "$PG_RESTORE" --list "$DUMP" >/dev/null 2>&1; then
    fail "Проверка pg_restore --list не прошла: дамп битый. Удаляю $DUMP"
    rm -f "$DUMP"
    return 1
  fi
  if ! "$PG_RESTORE" --exit-on-error --file=/dev/null "$DUMP" >/dev/null 2>&1; then
    fail "Полная проверка чтения pg_restore не прошла. Удаляю $DUMP"
    rm -f "$DUMP"
    return 1
  fi
  DUMP_OK=1
  log "Проверка TOC и полного чтения pg_restore: OK"
}
verify_dump || exit 1

DUMP_BYTES="$(stat -c %s "$DUMP")"
DUMP_SECS=$(( $(date '+%s') - DUMP_START ))
chmod 600 "$DUMP"
chown root:root "$DUMP"
log "Дамп готов: $(basename "$DUMP"), $(du -h "$DUMP" | awk '{print $1}') (${DUMP_BYTES} байт), ${DUMP_SECS} с, права $(stat -c '%a %U:%G' "$DUMP")"

# ── Роли (globals) ────────────────────────────────────────────────────────────
# Дамп сделан с --no-owner, поэтому роль cof в него не попала. На новом сервере
# без этого файла база создастся, но владельца и пароля роли не будет.
log "pg_dumpall --globals-only → $GLOBALS"
if sudo -u postgres "$PG_DUMPALL" --globals-only >"$GLOBALS"; then
  if [[ ! -s "$GLOBALS" ]]; then
    fail "pg_dumpall вернул пустой файл ролей — удаляю, бэкап неполный"
    rm -f "$GLOBALS"
    exit 1
  fi
  chmod 600 "$GLOBALS"
  chown root:root "$GLOBALS"
  GLOBALS_OK=1
  ROLE_COUNT="$(grep -c 'CREATE ROLE' "$GLOBALS" || true)"
  log "Роли выгружены: $ROLE_COUNT шт., файл $(basename "$GLOBALS")"
  if [[ "$ROLE_COUNT" -eq 0 ]]; then
    warn "В файле ролей нет ни одного CREATE ROLE — проверь, что база на месте"
  fi
else
  fail "pg_dumpall --globals-only упал: файла ролей нет. Дамп базы на месте, восстановление на чистом сервере будет неполным."
  RC=1
fi

# ── Выгрузка наружу ───────────────────────────────────────────────────────────
if [[ -n "$BACKUP_UPLOAD_CMD" && "$GLOBALS_OK" -eq 1 ]]; then
  log "Выгрузка полного комплекта наружу"
  UPLOAD_RC=0
  if [[ "$LOG_READY" -eq 1 ]]; then
    bash -c "$BACKUP_UPLOAD_CMD" cof-db-backup "$DUMP" "$GLOBALS" >>"$BACKUP_LOG" 2>&1 || UPLOAD_RC=$?
  else
    bash -c "$BACKUP_UPLOAD_CMD" cof-db-backup "$DUMP" "$GLOBALS" || UPLOAD_RC=$?
  fi
  if [[ "$UPLOAD_RC" -eq 0 ]]; then
    log "Выгрузка прошла"
  else
    warn "Выгрузка наружу не прошла (код $UPLOAD_RC). Локальный бэкап оставлен на месте: $DUMP"
    if [[ "$RC" -eq 0 ]]; then
      RC=2
    fi
  fi
elif [[ -n "$BACKUP_UPLOAD_CMD" ]]; then
  warn "Выгрузка пропущена: комплект копии неполный"
else
  log "BACKUP_UPLOAD_CMD не задан: выгрузки наружу нет, бэкап лежит только на этом же диске."
  log "Чтобы копия уезжала на другой хост, впиши команду в $DEFAULTS_FILE (примеры — в deploy/README.md)."
fi

# ── Ротация ───────────────────────────────────────────────────────────────────
# Do not sacrifice a previously complete recovery point for a partial new
# backup or a failed configured upload. The free-space gate on the next run
# prevents unbounded growth; investigate reported failures before pruning.
can_rotate() {
  [[ "$DUMP_OK" -eq 1 && "$GLOBALS_OK" -eq 1 && "$RC" -eq 0 ]]
}
if can_rotate; then
# Сначала по возрасту: старше BACKUP_KEEP_DAYS дней — на удаление.
OLD_FILES="$(find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'cof-*.dump' -o -name 'globals-*.sql' \) -mtime "+${BACKUP_KEEP_DAYS}" 2>/dev/null || true)"
if [[ -n "$OLD_FILES" ]]; then
  while IFS= read -r old; do
    if [[ -z "$old" ]]; then
      continue
    fi
    if rm -f "$old"; then
      log "Ротация: удалён файл старше ${BACKUP_KEEP_DAYS} дней — $(basename "$old")"
    else
      warn "Ротация: не смог удалить $old"
    fi
  done <<<"$OLD_FILES"
else
  log "Ротация: файлов старше ${BACKUP_KEEP_DAYS} дней нет"
fi

# Возраст не спасает, если дампы вдруг станут крупными: на этом VPS диск общий
# с базой и приложением, поэтому держим ещё и потолок объёма каталога.
prune_by_size() {
  local budget="$1" total oldest name stamp
  if [[ "$budget" -eq 0 ]]; then
    return 0
  fi
  while :; do
    total="$(du -sm "$BACKUP_DIR" 2>/dev/null | awk 'NR==1 {print $1}' || true)"
    if [[ ! "$total" =~ ^[0-9]+$ ]]; then
      warn "Не смог посчитать объём $BACKUP_DIR — потолок ${budget} МБ не проверяю"
      return 0
    fi
    if (( total <= budget )); then
      return 0
    fi
    # Самый старый дамп; свежий (тот, что только что снят) не удаляем никогда.
    oldest="$(ls -1t "$BACKUP_DIR"/cof-*.dump 2>/dev/null | tail -n 1 || true)"
    if [[ -z "$oldest" || "$oldest" == "$DUMP" ]]; then
      warn "Каталог $BACKUP_DIR больше ${budget} МБ, но удалять больше нечего — старые копии оставлены"
      return 0
    fi
    name="$(basename "$oldest")"
    stamp="${name#cof-}"
    stamp="${stamp%.dump}"
    log "Каталог больше ${budget} МБ: удаляю самый старый бэкап $name"
    if ! rm -f "$oldest" "$BACKUP_DIR/globals-$stamp.sql"; then
      warn "Не смог удалить $oldest — чистку по объёму прекращаю"
      return 0
    fi
  done
}
prune_by_size "$BACKUP_MAX_TOTAL_MB"
else
  warn "Ротация пропущена: новый комплект не подтверждён полностью"
fi

# ── Итог ──────────────────────────────────────────────────────────────────────
FILE_COUNT="$(find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'cof-*.dump' -o -name 'globals-*.sql' \) 2>/dev/null | wc -l)"
DIR_SIZE="$(du -sh "$BACKUP_DIR" 2>/dev/null | awk '{print $1}' || true)"
FREE_AFTER="$(df -h "$BACKUP_DIR" | awk 'NR==2 {print $4}' || true)"
log "Итого: файлов ${FILE_COUNT}, каталог ${DIR_SIZE}, свободно ${FREE_AFTER}"
if [[ "$LOG_READY" -eq 1 ]]; then
  log "Лог: $BACKUP_LOG"
fi
if [[ "$RC" -eq 0 ]]; then
  log "=== бэкап базы $BACKUP_DB закончен успешно ($(date '+%F %T')) ==="
else
  log "=== бэкап базы $BACKUP_DB закончен с замечаниями, код $RC ($(date '+%F %T')) ==="
fi
exit "$RC"
