#!/usr/bin/env bash
# Укрепление PostgreSQL для cof-board: чистка мёртвых строк pg_hba.conf
# и управляемое логирование в postgresql.conf.
#
# Запуск (нужен root):
#   sudo bash deploy/postgres/harden-postgres.sh
#
# Что делает:
#   1. Находит каталог кластера сам: pg_lsclusters, иначе /etc/postgresql/*/*.
#      Версия PostgreSQL нигде не захардкожена. Если кластеров несколько —
#      останавливается и просит указать каталог:
#        sudo COF_PG_CLUSTER_DIR=/etc/postgresql/16/main bash deploy/postgres/harden-postgres.sh
#   2. Складывает postgresql.conf и pg_hba.conf в /root/cof-pg-backup-<таймстамп>/.
#   3. Удаляет из pg_hba.conf три недостижимые строки `cof cof ... md5`:
#      их перекрывают общие правила scram-sha-256, стоящие выше. Перед удалением
#      проверяет, что общие правила (local all all peer, host all all 127.0.0.1/32
#      scram-sha-256, host all all ::1/128 scram-sha-256) действительно выше.
#      Если нет — не удаляет ничего и выходит с кодом 1.
#   4. Дописывает в конец postgresql.conf блок `# >>> cof-managed logging >>>`.
#      Повторный запуск перезаписывает блок, а не дублирует его.
#   5. Применяет только reload (SIGHUP). Restart не делается: он разорвал бы
#      живые соединения приложения.
#   6. Проверяет, что параметры применились, что в pg_hba.conf нет строк с
#      ошибками и что приложение видит базу. Если что-то не так — откатывает
#      оба конфига из бэкапа, делает reload и выходит с кодом 1.
#
# Чего НЕ делает: не трогает роли, пароли, базы и данные; не меняет остальные
# строки pg_hba.conf и настройки postgresql.conf; секретов не читает и не пишет.

set -euo pipefail

HEALTH_URL="${COF_HEALTH_URL:-http://127.0.0.1:3000/api/health}"
BACKUP_ROOT="${COF_PG_BACKUP_ROOT:-/root}"
BLOCK_BEGIN='# >>> cof-managed logging >>>'
BLOCK_END='# <<< cof-managed logging <<<'
# Незакомментированные значения этих параметров выше блока нас интересуют:
# наш блок в конце файла их переопределяет, но старые строки стоит показать.
PARAM_RE='^[[:space:]]*(log_connections|log_disconnections|log_statement|log_min_duration_statement|log_line_prefix)[[:space:]]*='

STAMP="$(date +%Y%m%d-%H%M%S)"
WORK_DIR="$(mktemp -d)"
BACKUP_DIR="$BACKUP_ROOT/cof-pg-backup-$STAMP"
CLUSTER_DIR=""
PG_CONF=""
PG_HBA=""
PG_VER=""
PG_CLUSTER=""
CONFIGS_TOUCHED=0
ROLLING_BACK=0

say() { printf '\n==> %s\n' "$*"; }
warn() { printf '[!] %s\n' "$*" >&2; }
# Выход с ошибкой: если конфиги уже правились, сначала откатываем их из бэкапа.
die() {
  printf '[x] %s\n' "$*" >&2
  if [[ "$CONFIGS_TOUCHED" -eq 1 && "$ROLLING_BACK" -eq 0 && -n "$PG_CONF" && -f "$BACKUP_DIR/postgresql.conf" ]]; then
    rollback_configs "Скрипт остановлен"
  fi
  exit 1
}

cleanup() { rm -rf "$WORK_DIR"; }

# psql от имени postgres: локальный сокет и peer-аутентификация, пароль не нужен.
psql_q() { sudo -u postgres psql -X -q -t -A -c "$1"; }

# ---------- откат ----------

reload_cluster() {
  local unit="postgresql@${PG_VER}-${PG_CLUSTER}.service"
  # На Debian/Ubuntu юнит postgresql.service — обёртка, её reload может быть
  # пустышкой. Поэтому сначала пробуем per-cluster юнит, потом pg_ctlcluster,
  # и только потом обёртку. Всё это reload (SIGHUP), не restart.
  if [[ -n "$(systemctl list-unit-files --no-legend "$unit" 2>/dev/null)" ]]; then
    echo "reload: systemctl reload $unit"
    systemctl reload "$unit"
    return 0
  fi
  if command -v pg_ctlcluster >/dev/null 2>&1; then
    echo "reload: pg_ctlcluster $PG_VER $PG_CLUSTER reload"
    pg_ctlcluster "$PG_VER" "$PG_CLUSTER" reload
    return 0
  fi
  echo "reload: systemctl reload postgresql"
  systemctl reload postgresql
}

rollback_configs() {
  local why="$1"
  if [[ "$ROLLING_BACK" -eq 1 ]]; then
    return 0
  fi
  ROLLING_BACK=1
  warn "$why — откатываю postgresql.conf и pg_hba.conf из $BACKUP_DIR"
  set +e
  cat "$BACKUP_DIR/postgresql.conf" > "$PG_CONF"
  cat "$BACKUP_DIR/pg_hba.conf" > "$PG_HBA"
  reload_cluster
  sleep 1
  echo "Контроль после отката: select 1 -> $(psql_q 'select 1' 2>&1 | tr -d '\n')"
  if curl -fsS --max-time 5 "$HEALTH_URL" -o "$WORK_DIR/health-after-rollback.json" 2>/dev/null; then
    echo "health после отката: $(head -c 300 "$WORK_DIR/health-after-rollback.json")"
  else
    warn "health после отката не ответил — смотри systemctl status cof-board и journalctl -u cof-board -n 50"
  fi
  set -e
  warn "Откат выполнен, конфиги вернулись к состоянию до запуска. Бэкап: $BACKUP_DIR"
}

# Любая неожиданная ошибка после правки конфигов тоже откатывает их.
on_err() {
  local code=$?
  set +e
  if [[ "$CONFIGS_TOUCHED" -eq 1 && "$ROLLING_BACK" -eq 0 && -n "$PG_CONF" && -f "$BACKUP_DIR/postgresql.conf" ]]; then
    ROLLING_BACK=1
    warn "Непредвиденная ошибка (код $code) после правки конфигов"
    cat "$BACKUP_DIR/postgresql.conf" > "$PG_CONF"
    cat "$BACKUP_DIR/pg_hba.conf" > "$PG_HBA"
    reload_cluster
    warn "Конфиги откатаны из $BACKUP_DIR"
  fi
  exit "$code"
}

trap on_err ERR
trap cleanup EXIT

# ---------- поиск кластера ----------

detect_cluster_dir() {
  local -a candidates=()
  local -a dirs=()
  local d ver cluster rest

  if [[ -n "${COF_PG_CLUSTER_DIR:-}" ]]; then
    candidates=("$COF_PG_CLUSTER_DIR")
  else
    if command -v pg_lsclusters >/dev/null 2>&1; then
      while read -r ver cluster rest; do
        if [[ "$ver" =~ ^[0-9]+$ && -n "$cluster" ]]; then
          candidates+=("/etc/postgresql/$ver/$cluster")
        fi
      done < <(pg_lsclusters -h 2>/dev/null || true)
    fi
    # Запасной путь: каталоги кластеров ищем сами, версию не угадываем.
    for d in /etc/postgresql/*/*; do
      if [[ -d "$d" ]]; then
        candidates+=("$d")
      fi
    done
  fi

  if [[ ${#candidates[@]} -gt 0 ]]; then
    while IFS= read -r d; do
      if [[ -f "$d/postgresql.conf" && -f "$d/pg_hba.conf" ]]; then
        dirs+=("$d")
      fi
    done < <(printf '%s\n' "${candidates[@]}" | sort -u)
  fi

  if [[ ${#dirs[@]} -eq 0 ]]; then
    echo "Не нашёл каталог кластера, где есть и postgresql.conf, и pg_hba.conf." >&2
    echo "Проверь на месте: pg_lsclusters; ls -d /etc/postgresql/*/*" >&2
    exit 1
  fi
  if [[ ${#dirs[@]} -gt 1 ]]; then
    echo "Найдено несколько кластеров PostgreSQL:" >&2
    for d in "${dirs[@]}"; do
      echo "  $d" >&2
    done
    echo "Какой из них прод — скрипт не угадывает. Укажи каталог явно:" >&2
    echo "  sudo COF_PG_CLUSTER_DIR=${dirs[0]} bash $0" >&2
    exit 1
  fi

  printf '%s\n' "${dirs[0]}"
}

# ---------- работа с файлами ----------

# Копируем содержимое поверх файла: владелец и права остаются прежними,
# а postgresql.conf принадлежит postgres:postgres — подменять его на root нельзя.
overwrite_keep_attrs() {
  local src="$1" dst="$2"
  cat "$src" > "$dst"
}

ensure_trailing_newline() {
  local f="$1"
  [[ -s "$f" ]] || return 0
  if [[ "$(tail -c 1 "$f" | wc -l | tr -d '[:space:]')" != "1" ]]; then
    printf '\n' >> "$f"
    echo "В конец добавлен перевод строки: файл им не заканчивался, блок склеился бы с последней настройкой."
  fi
}

# Вырезает управляемый блок, если он уже есть. Код 3 — маркер начала без конца.
strip_block() {
  local src="$1" dst="$2" rc=0
  set +e
  awk -v b="$BLOCK_BEGIN" -v e="$BLOCK_END" '
    function trim(s) { sub(/^[[:space:]]+/, "", s); sub(/[[:space:]]+$/, "", s); return s }
    {
      t = trim($0)
      if (t == b) { skip = 1; next }
      if (t == e) { skip = 0; next }
      if (!skip) print
    }
    END { if (skip) exit 3 }
  ' "$src" > "$dst"
  rc=$?
  set -e
  if [[ "$rc" -eq 3 ]]; then
    die "В $src есть '$BLOCK_BEGIN', но нет '$BLOCK_END' — блок битый. Файл не трогаю, разберись руками."
  fi
  if [[ "$rc" -ne 0 ]]; then
    die "awk не смог обработать $src (код $rc)"
  fi
}

print_diff() {
  local old="$1" new="$2"
  if diff -q "$old" "$new" >/dev/null 2>&1; then
    echo "  изменений нет"
    return 0
  fi
  # Хэши паролей (scram/md5) в конфигах не живут, но на всякий случай маскируем.
  diff -u "$old" "$new" | sed -E 's/(SCRAM-SHA-256\$[^[:space:]]*|md5[0-9a-fA-F]{32})/<скрыто>/g' || true
}

# ---------- проверки окружения ----------

if [[ "$(id -u)" -ne 0 ]]; then
  die "Запусти от root: sudo bash $0"
fi
command -v psql >/dev/null 2>&1 || die "Не нашёл psql — поставь postgresql-client и повтори"
command -v curl >/dev/null 2>&1 || die "Не нашёл curl — без него нечем проверить, что приложение видит базу"

say "Кластер"
CLUSTER_DIR="$(detect_cluster_dir)"
PG_CONF="$CLUSTER_DIR/postgresql.conf"
PG_HBA="$CLUSTER_DIR/pg_hba.conf"
PG_VER="$(basename "$(dirname "$CLUSTER_DIR")")"
PG_CLUSTER="$(basename "$CLUSTER_DIR")"
echo "Каталог:         $CLUSTER_DIR"
echo "Версия/кластер:  $PG_VER/$PG_CLUSTER"
echo "postgresql.conf: $(stat -c '%U:%G %a' "$PG_CONF")"
echo "pg_hba.conf:     $(stat -c '%U:%G %a' "$PG_HBA")"

say "Проверка состояния до правок"
psql_q 'select 1' >/dev/null || die "Кластер не отвечает на 'select 1' — ничего не меняю (systemctl status postgresql)"
HBA_ERR_BEFORE="$(psql_q 'select count(*) from pg_hba_file_rules where error is not null' || true)"
if [[ -z "$HBA_ERR_BEFORE" ]]; then
  die "Не смог прочитать pg_hba_file_rules — проверь на месте: sudo -u postgres psql -c 'select * from pg_hba_file_rules'"
fi
if [[ "$HBA_ERR_BEFORE" != "0" ]]; then
  warn "В pg_hba.conf уже есть строки с ошибками (count=$HBA_ERR_BEFORE):"
  psql_q "select line_number || ': ' || coalesce(error, '') from pg_hba_file_rules where error is not null" || true
  die "Сначала почини их руками: пока ошибки есть, скрипт не отличит свои правки от чужих."
fi
echo "Кластер отвечает, pg_hba.conf без ошибок (строк с error: 0)"

say "Бэкап в $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
cp -a "$PG_CONF" "$BACKUP_DIR/postgresql.conf"
cp -a "$PG_HBA" "$BACKUP_DIR/pg_hba.conf"
cat > "$BACKUP_DIR/ROLLBACK.txt" <<EOF
Откат конфигов PostgreSQL для cof-board (снято $STAMP).
Кластер: $CLUSTER_DIR

sudo cp -a $BACKUP_DIR/postgresql.conf $PG_CONF
sudo cp -a $BACKUP_DIR/pg_hba.conf $PG_HBA
sudo pg_ctlcluster $PG_VER $PG_CLUSTER reload     # именно reload, не restart

Проверка после отката:
  sudo -u postgres psql -c "show log_connections"
  curl -fsS $HEALTH_URL
EOF
echo "Сохранено: postgresql.conf, pg_hba.conf, ROLLBACK.txt"

# ---------- pg_hba.conf ----------

say "pg_hba.conf: ищу недостижимые строки 'cof cof ... md5'"
DEAD_LIST="$WORK_DIR/pg_hba.dead"
: > "$DEAD_LIST"
eval "$(awk -v deadfile="$DEAD_LIST" '
  function norm(s) {
    sub(/\r$/, "", s)
    sub(/[[:space:]]*#.*$/, "", s)
    gsub(/[[:space:]]+/, " ", s)
    sub(/^ /, "", s)
    sub(/ $/, "", s)
    return s
  }
  {
    line = norm($0)
    if (line == "local all all peer") { have_local = 1 }
    else if (line == "host all all 127.0.0.1/32 scram-sha-256") { have_v4 = 1 }
    else if (line == "host all all ::1/128 scram-sha-256") { have_v6 = 1 }
    else if (line == "local cof cof md5") {
      dead++
      if (!have_local) { miss_local = 1 }
      print NR "\t" $0 >> deadfile
    }
    else if (line == "host cof cof 127.0.0.1/32 md5") {
      dead++
      if (!have_v4) { miss_v4 = 1 }
      print NR "\t" $0 >> deadfile
    }
    else if (line == "host cof cof ::1/128 md5") {
      dead++
      if (!have_v6) { miss_v6 = 1 }
      print NR "\t" $0 >> deadfile
    }
  }
  END {
    printf "AWK_OK=1\n"
    printf "DEAD_LINES=%d\n", dead + 0
    printf "HAVE_LOCAL=%d\n", have_local + 0
    printf "HAVE_V4=%d\n", have_v4 + 0
    printf "HAVE_V6=%d\n", have_v6 + 0
    printf "MISS_LOCAL=%d\n", miss_local + 0
    printf "MISS_V4=%d\n", miss_v4 + 0
    printf "MISS_V6=%d\n", miss_v6 + 0
  }
' "$PG_HBA")"
# eval не заметит падение awk внутри подстановки, поэтому проверяем метку.
if [[ "${AWK_OK:-0}" -ne 1 ]]; then
  die "awk не смог разобрать $PG_HBA — файл не тронут, разберись руками"
fi

echo "Общие правила выше: local all all peer=${HAVE_LOCAL:-0}, host all all 127.0.0.1/32 scram-sha-256=${HAVE_V4:-0}, host all all ::1/128 scram-sha-256=${HAVE_V6:-0}"

if [[ "${DEAD_LINES:-0}" -eq 0 ]]; then
  echo "Недостижимых строк нет — pg_hba.conf не меняю."
else
  echo "Найдено строк для удаления: $DEAD_LINES"
  while IFS= read -r l; do
    printf '  строка %s\n' "$l"
  done < "$DEAD_LIST"

  MISSING=""
  if [[ "${MISS_LOCAL:-0}" -ne 0 ]]; then MISSING="$MISSING local all all peer;"; fi
  if [[ "${MISS_V4:-0}" -ne 0 ]]; then MISSING="$MISSING host all all 127.0.0.1/32 scram-sha-256;"; fi
  if [[ "${MISS_V6:-0}" -ne 0 ]]; then MISSING="$MISSING host all all ::1/128 scram-sha-256;"; fi
  if [[ -n "$MISSING" ]]; then
    die "СТОП: выше удаляемых строк нет общих правил:$MISSING
Удалять нельзя — приложение может потерять доступ к базе.
Проверь порядок правил в $PG_HBA руками. Файл не тронут."
  fi

  HBA_ATTRS_BEFORE="$(stat -c '%U:%G %a' "$PG_HBA")"
  CONFIGS_TOUCHED=1
  set +e
  awk '
    function norm(s) {
      sub(/\r$/, "", s)
      sub(/[[:space:]]*#.*$/, "", s)
      gsub(/[[:space:]]+/, " ", s)
      sub(/^ /, "", s)
      sub(/ $/, "", s)
      return s
    }
    {
      line = norm($0)
      if (line == "local cof cof md5") { next }
      if (line == "host cof cof 127.0.0.1/32 md5") { next }
      if (line == "host cof cof ::1/128 md5") { next }
      print
    }
  ' "$PG_HBA" > "$WORK_DIR/pg_hba.new"
  rc=$?
  set -e
  if [[ "$rc" -ne 0 ]]; then
    die "awk не смог переписать pg_hba.conf (код $rc) — файл не тронут"
  fi
  overwrite_keep_attrs "$WORK_DIR/pg_hba.new" "$PG_HBA"
  HBA_ATTRS_AFTER="$(stat -c '%U:%G %a' "$PG_HBA")"
  echo "Удалено строк: $DEAD_LINES. Права: было '$HBA_ATTRS_BEFORE', стало '$HBA_ATTRS_AFTER'"
  if [[ "$HBA_ATTRS_BEFORE" != "$HBA_ATTRS_AFTER" ]]; then
    warn "Владелец или права pg_hba.conf изменились — проверь на месте: ls -l $PG_HBA"
  fi

  # Похожие строки другого формата мы не трогали: о них надо знать.
  if grep -nE '^[[:space:]]*(local|host)[[:space:]]+cof[[:space:]]+cof[[:space:]]' "$PG_HBA" | grep -q 'md5'; then
    warn "Остались строки вида 'cof cof ... md5', но другого формата — проверь руками:"
    grep -nE '^[[:space:]]*(local|host)[[:space:]]+cof[[:space:]]+cof[[:space:]]' "$PG_HBA" | grep 'md5' || true
  fi
fi

# ---------- postgresql.conf ----------

say "postgresql.conf: блок управляемого логирования"
if grep -qxF "$BLOCK_BEGIN" "$PG_CONF"; then
  echo "Блок уже есть — перезаписываю его содержимое."
fi

cat > "$WORK_DIR/logging.block" <<'BLOCK_EOF'
# >>> cof-managed logging >>>
# Блок управляется deploy/postgres/harden-postgres.sh: при каждом запуске
# скрипт перезаписывает его целиком. Руками здесь не правь.
#
# Почему log_statement = 'ddl', а не 'all': доска шлёт мелкие запросы постоянно
# (обновление курсора примерно каждые 32 мс, поллинг каждые 250-750 мс). При 'all'
# это тысячи строк в лог ежесекундно, и на 2 ГБ RAM с ограниченным диском журнал
# съест место за сутки. 'ddl' показывает структурные изменения (CREATE/ALTER/DROP),
# а тяжёлые запросы ловит log_min_duration_statement ниже.
#
# Почему объём безопасен: приложение ходит через пул соединений, поэтому
# log_connections/log_disconnections дают по строке на подключение, а не на запрос;
# log_min_duration_statement = 1000 пишет только запросы дольше секунды.
#
# В postgresql.conf выигрывает последнее значение параметра, поэтому блок в конце
# файла переопределяет прежние значения этих параметров (если они были заданы выше).
log_connections = on
log_disconnections = on
log_line_prefix = '%m [%p] %h %q%u@%d '
log_statement = 'ddl'
log_min_duration_statement = 1000
# <<< cof-managed logging <<<
BLOCK_EOF

strip_block "$PG_CONF" "$WORK_DIR/postgresql.conf.trimmed"
if grep -qE "$PARAM_RE" "$WORK_DIR/postgresql.conf.trimmed"; then
  warn "Выше уже заданы эти параметры незакомментированными строками:"
  grep -nE "$PARAM_RE" "$WORK_DIR/postgresql.conf.trimmed" | sed 's/^/    /'
  warn "Блок в конце файла переопределяет их (последнее значение выигрывает). Старые строки оставляю как есть — убери их руками, если мешают."
fi

CONF_ATTRS_BEFORE="$(stat -c '%U:%G %a' "$PG_CONF")"
ensure_trailing_newline "$WORK_DIR/postgresql.conf.trimmed"
CONFIGS_TOUCHED=1
overwrite_keep_attrs "$WORK_DIR/postgresql.conf.trimmed" "$PG_CONF"
cat "$WORK_DIR/logging.block" >> "$PG_CONF"
CONF_ATTRS_AFTER="$(stat -c '%U:%G %a' "$PG_CONF")"
echo "Блок записан. Права: было '$CONF_ATTRS_BEFORE', стало '$CONF_ATTRS_AFTER'"
if [[ "$CONF_ATTRS_BEFORE" != "$CONF_ATTRS_AFTER" ]]; then
  warn "Владелец или права postgresql.conf изменились — проверь на месте: ls -l $PG_CONF"
fi

# ---------- проверки перед reload ----------

say "Проверка конфигов перед reload"
DATA_DIR="$(psql_q 'show data_directory' 2>/dev/null || true)"
PG_BIN="/usr/lib/postgresql/$PG_VER/bin/postgres"
if [[ -x "$PG_BIN" && -n "$DATA_DIR" ]]; then
  # Диагностика: её провал не должен откатывать уже применённые правки. В bash
  # ERR-trap срабатывает даже при `set +e`, поэтому снимаем его на время проверки.
  set +e
  trap - ERR
  # На Debian/Ubuntu postgresql.conf лежит в /etc, а не в каталоге данных,
  # поэтому config_file передаём явно: без него postgres -C падает с кодом 2
  # («could not access the server configuration file»).
  if command -v timeout >/dev/null 2>&1; then
    sudo -u postgres timeout 20 "$PG_BIN" -C log_connections -D "$DATA_DIR" -c "config_file=$PG_CONF" >"$WORK_DIR/pg-C.out" 2>"$WORK_DIR/pg-C.err"
  else
    sudo -u postgres "$PG_BIN" -C log_connections -D "$DATA_DIR" -c "config_file=$PG_CONF" >"$WORK_DIR/pg-C.out" 2>"$WORK_DIR/pg-C.err"
  fi
  PG_C_RC=$?
  trap on_err ERR
  set -e
  if [[ "$PG_C_RC" -eq 0 ]]; then
    echo "postgres -C: postgresql.conf разбирается, log_connections = $(tr -d '[:space:]' < "$WORK_DIR/pg-C.out")"
  else
    warn "postgres -C не прошёл: $(tr -d '\n' < "$WORK_DIR/pg-C.err")"
    warn "Проверь на месте: sudo -u postgres $PG_BIN -C log_connections -D $DATA_DIR -c config_file=$PG_CONF"
  fi
else
  warn "Не нашёл $PG_BIN или data_directory — синтаксис postgresql.conf заранее не проверен, проверь на месте"
fi

HBA_ERR_AFTER="$(psql_q 'select count(*) from pg_hba_file_rules where error is not null' || true)"
if [[ "$HBA_ERR_AFTER" != "0" ]]; then
  if [[ -z "$HBA_ERR_AFTER" ]]; then
    warn "Не смог прочитать pg_hba_file_rules после правки pg_hba.conf"
  else
    warn "В pg_hba.conf есть строки с ошибками (count=$HBA_ERR_AFTER):"
    psql_q "select line_number || ': ' || coalesce(error, '') from pg_hba_file_rules where error is not null" || true
  fi
  rollback_configs "pg_hba.conf не подтверждён как валидный по pg_hba_file_rules"
  exit 1
fi
echo "pg_hba_file_rules: строк с ошибками нет"

# ---------- применение ----------

say "Применяю reload (SIGHUP, без restart)"
reload_cluster

LOG_CONN=""
for _ in $(seq 1 5); do
  LOG_CONN="$(psql_q 'show log_connections' 2>/dev/null | tr -d '[:space:]' || true)"
  if [[ "$LOG_CONN" == *on* ]]; then
    break
  fi
  sleep 1
done

SELECT_ONE="$(psql_q 'select 1' 2>/dev/null || true)"

HEALTH_OK=0
for _ in $(seq 1 15); do
  if curl -fsS --max-time 5 "$HEALTH_URL" -o "$WORK_DIR/health.json" 2>/dev/null; then
    if grep -qE '"reachable"[[:space:]]*:[[:space:]]*false' "$WORK_DIR/health.json"; then
      HEALTH_OK=0
      break
    fi
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "$LOG_CONN" != *on* ]]; then
  rollback_configs "настройки не применились: show log_connections='${LOG_CONN:-пусто}'"
  exit 1
fi
if [[ "$SELECT_ONE" != "1" ]]; then
  rollback_configs "кластер не отвечает на 'select 1'"
  exit 1
fi
if [[ "$HEALTH_OK" -ne 1 ]]; then
  rollback_configs "приложение не подтвердило доступ к базе через $HEALTH_URL"
  exit 1
fi
if ! grep -qE '"reachable"[[:space:]]*:[[:space:]]*true' "$WORK_DIR/health.json"; then
  warn "В ответе health нет \"reachable\": true — форма ответа не та, что ожидалась. Проверь на месте: curl -fsS $HEALTH_URL"
fi

# Все проверки пройдены. Дальше только отчёт: автоматический откат больше не нужен,
# и мелкая осечка при печати не должна возвращать уже проверенные конфиги.
trap - ERR

# ---------- отчёт ----------

say "Отчёт"
echo "Кластер:            $CLUSTER_DIR (PostgreSQL $PG_VER, кластер $PG_CLUSTER)"
echo "Бэкап:              $BACKUP_DIR"
echo "pg_hba.conf:        удалено строк: ${DEAD_LINES:-0}"
if [[ -s "$DEAD_LIST" ]]; then
  while IFS= read -r l; do
    printf '  %s\n' "$l"
  done < "$DEAD_LIST"
fi
echo "pg_hba.conf:        строк с ошибками теперь: $(psql_q 'select count(*) from pg_hba_file_rules where error is not null' || echo '?')"
echo "log_connections:    $LOG_CONN"
echo "health:             $(head -c 300 "$WORK_DIR/health.json" 2>/dev/null || echo 'ответ не сохранён')"

echo
echo "Текущие значения параметров:"
for p in log_connections log_disconnections log_statement log_min_duration_statement log_line_prefix; do
  printf '  %-28s = %s\n' "$p" "$(psql_q "show $p" 2>/dev/null || echo '?')"
done

echo
echo "diff postgresql.conf (бэкап -> текущий):"
print_diff "$BACKUP_DIR/postgresql.conf" "$PG_CONF"
echo
echo "diff pg_hba.conf (бэкап -> текущий):"
print_diff "$BACKUP_DIR/pg_hba.conf" "$PG_HBA"

echo
echo "Правила pg_hba_file_rules для cof/loopback (сверху вниз, первое совпадение выигрывает):"
psql_q "select line_number || ' | ' || type || ' | db=' || array_to_string(database, ',') || ' | user=' || array_to_string(user_name, ',') || ' | ' || coalesce(address::text, '-') || ' | ' || coalesce(netmask::text, '-') || ' | ' || coalesce(auth_method, '-') || coalesce(' | error: ' || error, '') from pg_hba_file_rules where 'cof' = any(database) or 'all' = any(database) order by line_number" || warn "не смог прочитать pg_hba_file_rules — проверь на месте"

echo
echo "Откат (только reload, не restart):"
echo "  sudo cp -a $BACKUP_DIR/postgresql.conf $PG_CONF"
echo "  sudo cp -a $BACKUP_DIR/pg_hba.conf $PG_HBA"
echo "  sudo pg_ctlcluster $PG_VER $PG_CLUSTER reload"
echo "  (то же лежит в $BACKUP_DIR/ROLLBACK.txt)"

echo
echo "Что проверить руками — скрипт этого не проверял:"
echo "  1. Роль cof ходит по TCP на loopback: health отдаёт database.reachable=true."
echo "  2. Аудит подключений пишется: journalctl -u postgresql@$PG_VER-$PG_CLUSTER -n 50 --no-pager | grep -i 'connection authorized'"
echo "  3. Объём лога за сутки: du -h /var/log/postgresql/*.log — если растёт быстро, поднимай log_min_duration_statement."
echo "  4. Ротация: ls /etc/logrotate.d/postgresql-common"
echo "  5. Старые незакомментированные значения этих параметров выше блока (если были) остались — убери руками."
echo "  6. Что reload не оказался пустышкой: строка 'reload: ...' выше плюс show log_connections=on."
echo "DONE"
