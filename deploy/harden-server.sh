#!/usr/bin/env bash
# Идемпотентная установка edge-защиты для cof-board.com.
#
# Ставит: конфиг сайта nginx, зоны лимитов, realip-заготовку под Cloudflare,
# заголовки безопасности + CSP, fail2ban (фильтр + два джейла), systemd drop-in.
#
# Запуск (нужен root), из папки deploy рабочей копии на сервере:
#   sudo bash /var/www/cof-board/app/deploy/harden-server.sh
#
# НЕ трогает: /var/www/cof-board/.env, сертификаты letsencrypt, базу, UFW.
# Перед любым reload nginx прогоняет `nginx -t`; при ошибке откатывает конфиги
# из бэкапа /root/cof-backup-<timestamp>/ и выходит с кодом 1.

set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Запусти от root: sudo bash $0" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/root/cof-backup-$STAMP"

NGINX_SITE="/etc/nginx/sites-available/cof-board.com"
NGINX_CONFD="/etc/nginx/conf.d"
NGINX_SNIPPETS="/etc/nginx/snippets"
FAIL2BAN_DIR="/etc/fail2ban"
DROPIN_DIR="/etc/systemd/system/cof-board.service.d"
DROPIN="$DROPIN_DIR/10-hardening.conf"
HEALTH_URL="http://127.0.0.1:3000/api/health"

say() { printf '\n==> %s\n' "$*"; }
warn() { printf '[!] %s\n' "$*" >&2; }

# Windows-checkout и git могут принести CRLF. Для конфигов это безобидно, но
# для самого скрипта и для скриптов деплоя — нет, поэтому чистим на всякий случай.
strip_crlf() {
  local f="$1"
  [[ -f "$f" ]] || return 0
  grep -q $'\r' "$f" 2>/dev/null && sed -i 's/\r$//' "$f" || true
}

backup_path() {
  local src="$1"
  [[ -e "$src" ]] || return 0
  local rel="${src#/}"
  local dst="$BACKUP_DIR/$rel"
  mkdir -p "$(dirname "$dst")"
  cp -a "$src" "$dst"
}

say "Бэкап текущих конфигов в $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
for p in "$NGINX_SITE" \
         "$NGINX_CONFD/cof-limits.conf" \
         "$NGINX_CONFD/cof-cloudflare-realip.conf" \
         "$NGINX_SNIPPETS/cof-security-headers.conf" \
         "$FAIL2BAN_DIR/filter.d/cof-board.conf" \
         "$FAIL2BAN_DIR/jail.local" \
         "$DROPIN"; do
  backup_path "$p"
done
echo "Файлов сохранено: $(find "$BACKUP_DIR" -type f | wc -l)"

say "Проверка исходников в $SCRIPT_DIR"
for f in nginx/cof-board.com.conf \
         nginx/conf.d/cof-limits.conf \
         nginx/conf.d/cof-cloudflare-realip.conf \
         nginx/snippets/cof-security-headers.conf \
         fail2ban/filter.d/cof-board.conf \
         fail2ban/jail.local \
         systemd/cof-board.service.d/10-hardening.conf; do
  if [[ ! -f "$SCRIPT_DIR/$f" ]]; then
    echo "Нет файла $SCRIPT_DIR/$f — запусти скрипт из папки deploy репозитория" >&2
    exit 1
  fi
done

# Сертификаты не трогаем, но если пути в конфиге не совпадут с реальностью,
# `nginx -t` упадёт — лучше предупредить заранее.
if [[ ! -d /etc/letsencrypt/live/cof-board.com && ! -d /etc/letsencrypt/live/www.cof-board.com ]]; then
  warn "Не нашёл /etc/letsencrypt/live/cof-board.com — проверь пути ssl_certificate в конфиге сайта"
fi
if [[ ! -f /etc/letsencrypt/ssl-dhparams.pem ]]; then
  warn "Нет /etc/letsencrypt/ssl-dhparams.pem — поправь ssl_dhparam в конфиге сайта"
fi
if [[ ! -d /var/www/certbot ]]; then
  warn "Нет /var/www/certbot — проверь root в location /.well-known/acme-challenge/ (grep -r webroot /etc/letsencrypt/renewal/)"
fi

say "Установка конфигов nginx"
install -d "$NGINX_CONFD" "$NGINX_SNIPPETS"
install -m 644 "$SCRIPT_DIR/nginx/cof-board.com.conf" "$NGINX_SITE"
install -m 644 "$SCRIPT_DIR/nginx/conf.d/cof-limits.conf" "$NGINX_CONFD/cof-limits.conf"
install -m 644 "$SCRIPT_DIR/nginx/conf.d/cof-cloudflare-realip.conf" "$NGINX_CONFD/cof-cloudflare-realip.conf"
install -m 644 "$SCRIPT_DIR/nginx/snippets/cof-security-headers.conf" "$NGINX_SNIPPETS/cof-security-headers.conf"
strip_crlf "$NGINX_SITE"
strip_crlf "$NGINX_CONFD/cof-limits.conf"
strip_crlf "$NGINX_CONFD/cof-cloudflare-realip.conf"
strip_crlf "$NGINX_SNIPPETS/cof-security-headers.conf"

# Симлинк из sites-enabled должен уже существовать (его делает setup-server-git.sh
# или первичная настройка nginx). Если нет — создаём, это идемпотентно.
if [[ ! -e /etc/nginx/sites-enabled/cof-board.com ]]; then
  ln -sfn "$NGINX_SITE" /etc/nginx/sites-enabled/cof-board.com
  echo "Создан симлинк /etc/nginx/sites-enabled/cof-board.com"
fi

say "Проверка конфигурации nginx"
if ! nginx -t; then
  warn "nginx -t не прошёл — откатываю конфиги из $BACKUP_DIR"
  for p in "$NGINX_SITE" \
           "$NGINX_CONFD/cof-limits.conf" \
           "$NGINX_CONFD/cof-cloudflare-realip.conf" \
           "$NGINX_SNIPPETS/cof-security-headers.conf"; do
    rel="${p#/}"
    if [[ -e "$BACKUP_DIR/$rel" ]]; then
      mkdir -p "$(dirname "$p")"
      cp -a "$BACKUP_DIR/$rel" "$p"
    else
      rm -f "$p"
    fi
  done
  nginx -t || warn "После отката nginx -t всё ещё падает — разбирайся руками, nginx НЕ перезапущен"
  exit 1
fi
systemctl reload nginx
echo "nginx перезагружен с новым конфигом"

say "fail2ban"
if ! command -v fail2ban-client >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq fail2ban
else
  echo "Пакет fail2ban уже установлен, apt не трогаем"
fi
install -d "$FAIL2BAN_DIR/filter.d"
install -m 644 "$SCRIPT_DIR/fail2ban/filter.d/cof-board.conf" "$FAIL2BAN_DIR/filter.d/cof-board.conf"
install -m 644 "$SCRIPT_DIR/fail2ban/jail.local" "$FAIL2BAN_DIR/jail.local"
strip_crlf "$FAIL2BAN_DIR/filter.d/cof-board.conf"
strip_crlf "$FAIL2BAN_DIR/jail.local"

# fail2ban ругается на синтаксис до старта — ловим это здесь, чтобы не ловить в бою.
if command -v fail2ban-client >/dev/null 2>&1 && ! fail2ban-client -t; then
  warn "fail2ban-client -t не прошёл. Джейл cof-board останется выключенным; лог: journalctl -u fail2ban -n 50"
else
  systemctl enable fail2ban
  systemctl restart fail2ban
  sleep 2
fi

say "systemd drop-in для cof-board"
install -d "$DROPIN_DIR"
install -m 644 "$SCRIPT_DIR/systemd/cof-board.service.d/10-hardening.conf" "$DROPIN"
strip_crlf "$DROPIN"
systemctl daemon-reload
systemctl restart cof-board

say "Health-check $HEALTH_URL (до 60 секунд)"
HEALTH_OK=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/tmp/cof-health.json 2>/dev/null; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" -eq 1 ]]; then
  echo "health: $(head -c 400 /tmp/cof-health.json)"
else
  warn "Приложение не ответило за 60 секунд — откатываю drop-in и перезапускаю cof-board"
  if [[ -e "$BACKUP_DIR/${DROPIN#/}" ]]; then
    cp -a "$BACKUP_DIR/${DROPIN#/}" "$DROPIN"
  else
    rm -f "$DROPIN"
  fi
  systemctl daemon-reload
  systemctl restart cof-board || true
  for _ in $(seq 1 30); do
    curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1 && break
    sleep 1
  done
  journalctl -u cof-board -n 30 --no-pager || true
  warn "Конфиги nginx оставлены новыми. Логи и откат: $BACKUP_DIR"
  exit 1
fi

say "Отчёт"
F2B_VERSION="не установлен"
if command -v fail2ban-client >/dev/null 2>&1; then
  F2B_VERSION="$(fail2ban-client --version 2>&1 | head -1)"
fi
echo "nginx:        $(nginx -v 2>&1)"
echo "fail2ban:     $F2B_VERSION"
echo "fail2ban:     $(systemctl is-active fail2ban 2>/dev/null || true) / $(systemctl is-enabled fail2ban 2>/dev/null || true)"
echo "cof-board:    $(systemctl is-active cof-board) / $(systemctl is-enabled cof-board)"
if command -v fail2ban-client >/dev/null 2>&1; then
  echo "banaction:    $(fail2ban-client -d 2>/dev/null | grep -m1 -i 'banaction' || echo 'не определился — проверь /etc/fail2ban/action.d/')"
  echo "jail cof-board: $(fail2ban-client status cof-board 2>/dev/null | tr '\n' ' ' || echo 'не активен')"
  echo "jail sshd:      $(fail2ban-client status sshd 2>/dev/null | tr '\n' ' ' || echo 'не активен')"
fi
echo "limit_req:    $(grep -h 'zone=' "$NGINX_CONFD/cof-limits.conf" | wc -l) зон объявлено"
echo "health:       OK ($HEALTH_URL)"
echo
echo "Бэкап предыдущих конфигов: $BACKUP_DIR"
echo "Откат nginx:  cp -a $BACKUP_DIR/etc/nginx/. /etc/nginx/ && nginx -t && systemctl reload nginx"
echo "Откат systemd: rm -f $DROPIN && systemctl daemon-reload && systemctl restart cof-board"
echo
echo "Что проверить руками:"
echo "  1. systemd-analyze security cof-board | tail -3"
echo "  2. curl -sI https://cof-board.com | grep -Ei 'content-security|strict-transport|x-frame'"
echo "  3. sudo fail2ban-regex /var/log/nginx/access.log /etc/fail2ban/filter.d/cof-board.conf"
echo "  4. открыть /api/boards/<id>/live в браузере — SSE должен жить дольше 90 секунд"
echo "  5. если сайт за Cloudflare — включить conf.d/cof-cloudflare-realip.conf (см. deploy/cloudflare/README.md)"
echo "DONE"
