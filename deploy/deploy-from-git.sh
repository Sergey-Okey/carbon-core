#!/usr/bin/env bash
# Deploy origin/$BRANCH onto the VPS.
# Safe on a 2G box: ensures swap, frees WARP during build, caps Node heap.
# Tolerates CRLF if a Windows checkout ever lands in the tree.

set -euo pipefail

APP_DIR="${COF_APP_DIR:-/var/www/cof-board/app}"
ENV_FILE="${COF_ENV_FILE:-/var/www/cof-board/.env}"
BRANCH="${COF_DEPLOY_BRANCH:-stable}"
LOG_FILE="${COF_DEPLOY_LOG:-/var/log/cof-board-deploy.log}"
LOCK_FILE="/tmp/cof-board-deploy.lock"
APP_USER="${COF_APP_USER:-ubuntuuser}"
SWAP_FILE="${COF_SWAP_FILE:-/swapfile}"
SWAP_SIZE_MB="${COF_SWAP_SIZE_MB:-2048}"
NODE_HEAP_MB="${COF_NODE_HEAP_MB:-1536}"

exec >>"$LOG_FILE" 2>&1
echo "=== deploy $(date -Is) branch=$BRANCH ==="

if ! flock -n 9; then
  echo "Deploy already running, skip"
  exit 0
fi 9>"$LOCK_FILE"

if [[ ! -d "$APP_DIR/.git" ]]; then
  echo "Missing git repo at $APP_DIR"
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file at $ENV_FILE"
  exit 1
fi

ensure_swap() {
  if swapon --show | grep -q .; then
    return 0
  fi
  if [[ ! -s "$SWAP_FILE" ]]; then
    echo "Creating ${SWAP_SIZE_MB}M swap at $SWAP_FILE"
    if ! fallocate -l "${SWAP_SIZE_MB}M" "$SWAP_FILE" 2>/dev/null; then
      dd if=/dev/zero of="$SWAP_FILE" bs=1M count="$SWAP_SIZE_MB" status=none
    fi
    chmod 600 "$SWAP_FILE"
    mkswap "$SWAP_FILE"
  fi
  swapon "$SWAP_FILE" || true
  if [[ -f /etc/fstab ]] && ! grep -q "^${SWAP_FILE} " /etc/fstab; then
    echo "${SWAP_FILE} none swap sw 0 0" >>/etc/fstab
  fi
}

normalize_script_crlf() {
  local path="$1"
  if [[ -f "$path" ]] && grep -q $'\r' "$path" 2>/dev/null; then
    echo "Stripping CRLF from $path"
    sed -i 's/\r$//' "$path"
  fi
}

sudo -u "$APP_USER" git config --global --add safe.directory "$APP_DIR" 2>/dev/null || true
sudo -u "$APP_USER" git -C "$APP_DIR" fetch origin "$BRANCH"
sudo -u "$APP_USER" git -C "$APP_DIR" reset --hard "origin/$BRANCH"

# Чекаут должен оставаться чистым: в прошлые ручные выкатки здесь оседали
# лишние файлы (например, строчки лога, записанные не туда). Игнорируемые
# каталоги сборки (node_modules, .output, .nuxt) команда не трогает.
sudo -u "$APP_USER" git -C "$APP_DIR" clean -fdq

# Keep the live entrypoint + repo scripts Unix-LF after every pull.
normalize_script_crlf "$APP_DIR/deploy/deploy-from-git.sh"
normalize_script_crlf "$APP_DIR/deploy/setup-server-git.sh"
normalize_script_crlf "$APP_DIR/deploy/harden-server.sh"
normalize_script_crlf "$APP_DIR/deploy/webhook-listener.mjs"
install -m 755 "$APP_DIR/deploy/deploy-from-git.sh" /var/www/cof-board/deploy-from-git.sh
normalize_script_crlf /var/www/cof-board/deploy-from-git.sh

ensure_swap
echo "Memory before build:"
free -h || true

WARPED=0
restore_warp() {
  if [[ "$WARPED" -eq 1 ]]; then
    systemctl start warp-svc || true
    WARPED=0
  fi
}
trap restore_warp EXIT

if systemctl is-active --quiet warp-svc 2>/dev/null; then
  echo "Stopping warp-svc for build headroom"
  systemctl stop warp-svc || true
  WARPED=1
fi

# Сборка перезаписывает .output целиком, а сервис всё это время крутит старый.
# Если шаг после `npm run build` падает, на диске остаётся новая сборка, а в
# памяти — старый рендерер: HTML отдаёт хэши чанков, которых на диске уже нет,
# и весь сайт ложится на 404 (так вышло 26.10 после `npm install --omit=dev`).
# Поэтому держим копию предыдущей .output на жёстких ссылках и откатываемся на
# неё при любой ошибке — процесс и файлы всегда соответствуют друг другу.
PREV_OUTPUT="$APP_DIR/.output.prev"
rm -rf "$PREV_OUTPUT"
if [[ -d "$APP_DIR/.output" ]]; then
  cp -al "$APP_DIR/.output" "$PREV_OUTPUT"
fi

rollback_output() {
  if [[ -d "$PREV_OUTPUT" ]]; then
    echo "Rolling .output back to the previous build $(date -Is)"
    rm -rf "$APP_DIR/.output"
    mv "$PREV_OUTPUT" "$APP_DIR/.output"
  fi
}

BUILD_OK=0
if sudo -u "$APP_USER" bash -lc "
  set -euo pipefail
  cd '$APP_DIR'
  set -a
  source '$ENV_FILE'
  set +a
  export NODE_ENV=production
  export NODE_OPTIONS=\"\${NODE_OPTIONS:---max-old-space-size=${NODE_HEAP_MB}}\"
  export NUXT_PUBLIC_WEB_APP_URL=\"\${NUXT_PUBLIC_WEB_APP_URL:-https://cof-board.com}\"
  echo \"NODE_OPTIONS=\$NODE_OPTIONS\"
  # Лок и сервер могут стоять на разных мажорных версиях npm: тогда ci ругается
  # на платформенные optional-пакеты. Ставим строго по локу, иначе достраиваем.
  if ! npm ci --no-audit --no-fund; then
    echo 'npm ci failed (lock written by another npm version) — falling back to npm install'
    npm install --no-audit --no-fund
  fi
  npm run build
  # Nitro's node-server output is standalone; reinstalling can break its external imports.
"; then
  BUILD_OK=1
fi

restore_warp
trap - EXIT

if [[ "$BUILD_OK" -ne 1 ]]; then
  echo "Deploy steps failed $(date -Is), service left on the previous build"
  rollback_output
  exit 1
fi

systemctl restart cof-board
sleep 3

if curl -sf http://127.0.0.1:3000/api/health >/dev/null; then
  rm -rf "$PREV_OUTPUT"
  echo "Deploy OK $(date -Is) HEAD=$(sudo -u "$APP_USER" git -C "$APP_DIR" rev-parse --short HEAD)"
else
  echo "Health check failed after restart $(date -Is), rolling the service back"
  rollback_output
  systemctl restart cof-board
  exit 1
fi
