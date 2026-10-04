#!/usr/bin/env bash
# Установка ежедневного бэкапа базы cof для cof-board.com (Ubuntu 24.04, PostgreSQL 16).
#
# Установка:
#   sudo bash /var/www/cof-board/app/deploy/install-db-backup.sh
# Удаление (бэкапы остаются на диске):
#   sudo bash /var/www/cof-board/app/deploy/install-db-backup.sh --uninstall
#
# Что ставится:
#   /usr/local/bin/cof-db-backup  — дампер (копия deploy/backup-db.sh, 750 root:root)
#   /etc/cron.d/cof-db-backup     — запуск раз в сутки в 03:20, MAILTO=""
#   /etc/default/cof-db-backup    — настройки; создаётся, только если файла ещё нет
#
# Почему /usr/local/bin, а не дерево приложения: cron ходит по абсолютному пути,
# а деплой делает `git reset --hard` и пересобирает .output — резервное
# копирование не должно зависеть от того, чем закончился последний билд.
# Скрипт в репозитории — источник; после `git pull`, в котором менялся
# deploy/backup-db.sh, установщик надо прогнать снова.
#
# Идемпотентно: повторный запуск переставляет cron и бинарь и делает ещё один
# бэкап. Предыдущие версии файлов сохраняются в /root/cof-backup-<таймстамп>/.
# Бэкапы базы, лог и /etc/default/cof-db-backup установщик не удаляет никогда.
#
# Код выхода = код выхода дампера: 0 — всё хорошо, 1 — бэкап неполный,
# 2 — бэкап на месте, но выгрузка наружу не прошла.

grep -q $'\r' "$0" 2>/dev/null && { COF_T="$(mktemp)"; sed 's/\r$//' "$0" >"$COF_T"; export COF_INSTALL_SELF_DIR="$(cd "$(dirname "$0")" && pwd)"; echo "В $0 нашлись CRLF — перезапускаю нормализованную копию $COF_T"; exec bash "$COF_T" "$@" ; } # CRLF-страховка

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Запусти от root: sudo bash $0" >&2
  exit 1
fi

SCRIPT_DIR="${COF_INSTALL_SELF_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
SOURCE="$SCRIPT_DIR/backup-db.sh"

BIN_PATH="/usr/local/bin/cof-db-backup"
CRON_FILE="/etc/cron.d/cof-db-backup"
DEFAULTS_FILE="/etc/default/cof-db-backup"
STAMP="$(date +%Y%m%d-%H%M%S)"
SNAPSHOT_DIR="/root/cof-backup-$STAMP"

say() { printf '\n==> %s\n' "$*"; }
warn() { printf '[!] %s\n' "$*" >&2; }

usage() {
  cat <<'EOF' | sed 's/\r$//'
Установка ежедневного бэкапа базы cof.

  sudo bash deploy/install-db-backup.sh              поставить и снять первый бэкап
  sudo bash deploy/install-db-backup.sh --uninstall  снять cron и бинарь, бэкапы оставить

Настройки после установки: /etc/default/cof-db-backup (там же выгрузка наружу).
Лог: /var/log/cof-db-backup.log
EOF
}

MODE="install"
while (( $# > 0 )); do
  case "$1" in
    --uninstall)
      MODE="uninstall"
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      warn "Не понимаю аргумент '$1'"
      usage >&2
      exit 1
      ;;
  esac
  shift
done

# Настройки могли остаться от прошлой установки — берём пути оттуда, чтобы
# отчёт и удаление смотрели в тот же каталог, что и дампер.
if [[ -r "$DEFAULTS_FILE" ]]; then
  # shellcheck source=/dev/null
  . "$DEFAULTS_FILE"
fi
: "${BACKUP_DB:=cof}"
: "${BACKUP_DIR:=/var/backups/cof}"
: "${BACKUP_LOG:=/var/log/cof-db-backup.log}"
: "${BACKUP_MIN_FREE_MB:=500}"
: "${BACKUP_KEEP_DAYS:=14}"
: "${BACKUP_MAX_TOTAL_MB:=2048}"

backup_path() {
  local src="$1"
  [[ -e "$src" ]] || return 0
  local rel="${src#/}"
  local dst="$SNAPSHOT_DIR/$rel"
  mkdir -p "$(dirname "$dst")"
  cp -a "$src" "$dst"
}

if [[ "$MODE" == "uninstall" ]]; then
  say "Удаляю установку"
  if [[ -f "$CRON_FILE" ]]; then
    rm -f "$CRON_FILE"
    echo "Снят $CRON_FILE — cron больше не запускает бэкап"
  else
    echo "$CRON_FILE уже нет"
  fi
  if [[ -f "$BIN_PATH" ]]; then
    rm -f "$BIN_PATH"
    echo "Удалён $BIN_PATH"
  else
    echo "$BIN_PATH уже нет"
  fi
  echo
  echo "Копии в $BACKUP_DIR не тронуты:"
  ls -lh "$BACKUP_DIR" 2>/dev/null || echo "  (каталога $BACKUP_DIR нет)"
  echo
  echo "$DEFAULTS_FILE и лог $BACKUP_LOG оставлены на месте — удали руками, если больше не нужны:"
  echo "  sudo rm -f $DEFAULTS_FILE $BACKUP_LOG"
  echo "DONE"
  exit 0
fi

say "Проверяю, что есть чем работать"
if [[ ! -f "$SOURCE" ]]; then
  warn "Нет файла $SOURCE — запусти установщик из папки deploy репозитория"
  exit 1
fi
for tool in pg_dump pg_dumpall pg_restore psql; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    warn "Не нашёл $tool в PATH ($PATH). На этом сервере ожидается postgresql-client-16."
    exit 1
  fi
done
if ! sudo -u postgres psql -tAc 'select 1' -d "$BACKUP_DB" >/dev/null 2>&1; then
  warn "Не могу подключиться к базе $BACKUP_DB под ролью postgres. PostgreSQL запущен? База называется $BACKUP_DB?"
  exit 1
fi
echo "pg_dump:        $(sudo -u postgres pg_dump --version 2>/dev/null || echo 'не отвечает')"
echo "база:           $BACKUP_DB доступна под ролью postgres"
echo "каталог копий:  $BACKUP_DIR"

say "Готовлю дампер"
# Копия без CRLF: Windows-чекаут не должен оставить в /usr/local/bin файл,
# который падает на `#!/usr/bin/env bash\r` или на `then\r`.
TMP_SCRIPT="$(mktemp)"
cp "$SOURCE" "$TMP_SCRIPT"
sed -i 's/\r$//' "$TMP_SCRIPT"
# bash -n ничего не запускает, только разбирает синтаксис — дешёвая страховка
# против установки сломанного бинаря по cron.
if ! bash -n "$TMP_SCRIPT"; then
  warn "bash -n не прошёл: в $SOURCE синтаксическая ошибка. Установка отменена, ничего не изменено."
  rm -f "$TMP_SCRIPT"
  exit 1
fi
if [[ -f "$BIN_PATH" ]]; then
  echo "$BIN_PATH уже стоял — сохраняю предыдущую версию и обновляю"
fi
backup_path "$BIN_PATH"
backup_path "$CRON_FILE"
install -m 750 -o root -g root "$TMP_SCRIPT" "$BIN_PATH"
rm -f "$TMP_SCRIPT"
chmod 750 "$BIN_PATH"
chown root:root "$BIN_PATH"
echo "Поставлен $BIN_PATH (750 root:root)"

say "Ставлю расписание"
# MAILTO="" — cron не пытается слать письма (и не копит их в /var/mail/root):
# всё, что нужно знать, дампер пишет в $BACKUP_LOG.
# В имени файла нет точек: cron.d игнорирует файлы с точками в имени.
cat <<'EOF' | sed 's/\r$//' >"$CRON_FILE"
# Ежедневный бэкап базы cof. Ставит deploy/install-db-backup.sh.
# MAILTO пустой: письма не шлём, отчёт — в /var/log/cof-db-backup.log.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=""
20 3 * * * root /usr/local/bin/cof-db-backup
EOF
chmod 644 "$CRON_FILE"
chown root:root "$CRON_FILE"
echo "Поставлен $CRON_FILE: 20 3 * * * root $BIN_PATH"

say "Файл настроек"
if [[ -f "$DEFAULTS_FILE" ]]; then
  echo "$DEFAULTS_FILE уже есть — не трогаю, правь его"
else
  cat <<'EOF' | sed 's/\r$//' >"$DEFAULTS_FILE"
# Настройки ежедневного бэкапа базы cof. Читает /usr/local/bin/cof-db-backup.
# Обычные переменные оболочки: без export, без кавычек вокруг чисел.

# Куда класть копии и сколько держать.
BACKUP_DIR=/var/backups/cof
BACKUP_KEEP_DAYS=14
BACKUP_MAX_TOTAL_MB=2048
BACKUP_MIN_FREE_MB=500
BACKUP_LOG=/var/log/cof-db-backup.log
BACKUP_DB=cof

# ВЫГРУЗКА НАРУЖУ.
# Пока строка пуста, единственная копия лежит на том же диске, что и база:
# смерть VPS унесёт и базу, и бэкап. Локальные копии спасают от «дропнул
# таблицу» и от битого апдейта, а не от потери машины.
#
# Команда выполняется через bash -c. Свежий дамп приходит первым аргументом
# ($1), файл с ролями — вторым ($2). Ненулевой код возврата = выгрузка не
# прошла: дампер оставит копию на месте и выйдет с кодом 2.
#
# rclone — S3, Backblaze B2, Яндекс.Диск, Google Drive (сначала rclone config):
# BACKUP_UPLOAD_CMD='rclone copy "$1" cof-backups:db/ && rclone copy "$2" cof-backups:db/'
#
# scp на другую машину (ключ root без пароля, каталог на той стороне уже есть):
# BACKUP_UPLOAD_CMD='scp -q "$1" "$2" backup@203.0.113.10:/srv/cof-db/'
#
BACKUP_UPLOAD_CMD=
EOF
  chmod 644 "$DEFAULTS_FILE"
  chown root:root "$DEFAULTS_FILE"
  echo "Создан $DEFAULTS_FILE (шаблон, выгрузка наружу пока выключена)"
fi

say "Первый бэкап (заодно проверит, что дампер работает)"
BACKUP_RC=0
"$BIN_PATH" || BACKUP_RC=$?
if [[ "$BACKUP_RC" -ne 0 ]]; then
  warn "Дампер вышел с кодом $BACKUP_RC — смотри $BACKUP_LOG"
  if [[ "$BACKUP_RC" -eq 2 ]]; then
    warn "Дамп при этом снят и проверен: упала только выгрузка наружу (BACKUP_UPLOAD_CMD)"
  fi
fi

say "Отчёт"
LATEST="$(ls -1t "$BACKUP_DIR"/cof-*.dump 2>/dev/null | head -n 1 || true)"
if [[ -z "$LATEST" ]]; then
  warn "В $BACKUP_DIR нет ни одного дампа — установка стоит, но бэкапа нет"
  exit 1
fi
LATEST_GLOBALS="$(ls -1t "$BACKUP_DIR"/globals-*.sql 2>/dev/null | head -n 1 || true)"
echo "Дамп:             $LATEST"
echo "Размер:           $(du -h "$LATEST" | awk '{print $1}') ($(stat -c %s "$LATEST") байт)"
echo "Права:            $(stat -c '%a %U:%G' "$LATEST")"
if [[ -n "$LATEST_GLOBALS" ]]; then
  echo "Роли:             $LATEST_GLOBALS"
else
  warn "Файла globals-*.sql нет: восстановление на чистом сервере будет неполным (нет роли cof)"
  if [[ "$BACKUP_RC" -eq 0 ]]; then
    BACKUP_RC=1
  fi
fi
if pg_restore --list "$LATEST" >/dev/null 2>&1; then
  echo "pg_restore --list: OK, объектов в архиве: $(pg_restore --list "$LATEST" | grep -c . || true)"
else
  echo "pg_restore --list: НЕ ПРОШЁЛ — дамп битый, разбирайся до того, как он понадобится"
  BACKUP_RC=1
fi
echo
echo "Каталог $BACKUP_DIR:"
ls -lh "$BACKUP_DIR" 2>/dev/null || true
echo
echo "Хранение:         ${BACKUP_KEEP_DAYS} дней, потолок каталога ${BACKUP_MAX_TOTAL_MB} МБ, порог свободного места ${BACKUP_MIN_FREE_MB} МБ"
echo "Свободно на диске: $(df -h "$BACKUP_DIR" | awk 'NR==2 {print $4 " из " $2}' || true)"
echo "Лог:               $BACKUP_LOG"
echo "cron:              $(systemctl is-active cron 2>/dev/null || true) / $(systemctl is-enabled cron 2>/dev/null || true)"
if [[ -d "$SNAPSHOT_DIR" ]]; then
  echo "Предыдущие версии файлов сохранены: $SNAPSHOT_DIR"
fi

say "Выгрузка наружу — прочитай, это самое слабое место"
if grep -qE '^[[:space:]]*BACKUP_UPLOAD_CMD=[^[:space:]]' "$DEFAULTS_FILE" 2>/dev/null; then
  echo "BACKUP_UPLOAD_CMD задан — копия уезжает с этой машины. Проверь, что она там действительно появляется."
else
  cat <<'EOF' | sed 's/\r$//'
BACKUP_UPLOAD_CMD пустой. Значит, копия базы лежит на том же диске, что и база.
Умрёт VPS, сгорит диск, провайдер потеряет узел — потеряешь и базу, и бэкап.
От этого спасает только копия на другом хосте.

Впиши в /etc/default/cof-db-backup одну строку, например для rclone:

  BACKUP_UPLOAD_CMD='rclone copy "$1" cof-backups:db/ && rclone copy "$2" cof-backups:db/'

или для scp на другую машину:

  BACKUP_UPLOAD_CMD='scp -q "$1" "$2" backup@203.0.113.10:/srv/cof-db/'

После этого прогони руками и посмотри лог:

  sudo /usr/local/bin/cof-db-backup
  sudo tail -30 /var/log/cof-db-backup.log
EOF
fi

say "Что проверить руками"
echo "  1. sudo cat $CRON_FILE              — строка 20 3 * * * root $BIN_PATH"
echo "  2. sudo tail -30 $BACKUP_LOG             — после 03:20 там будет свежая запись"
echo "  3. sudo $BIN_PATH                        — прогнать руками: лок не должен мешать"
echo "  4. sudo ls -lh $BACKUP_DIR            — дамп и globals, права 600"
echo "  5. восстановление в отдельную базу — deploy/README.md, раздел «Резервные копии базы»"
echo
echo "Откат: sudo bash $SCRIPT_DIR/install-db-backup.sh --uninstall"
echo "DONE"
exit "$BACKUP_RC"
