#!/usr/bin/env bash
# Install a reviewed copy at /usr/local/sbin/cof-deploy-stable, owned by root.
# Do not run deployment scripts from the checkout under sudo.
set -Eeuo pipefail

[[ "$EUID" == 0 && "$#" == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || {
  echo 'Expected one immutable stable commit SHA (root-only launcher).' >&2
  exit 2
}
sha=$1
export PATH=/opt/node-v22.22.3-linux-x64/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C
umask 022
root=/var/www/cof-board
live="$root/app"
previous="$root/app-auto-previous"
builder=cofbuild
service=cof-board.service
repo=https://github.com/Sergey-Okey/carbon-core.git

# Keep the lock and the release parent inaccessible for writes by build/runtime users.
[[ -d "$root" && ! -L "$root" && "$(stat -c '%u' "$root")" == 0 ]]
[[ -z "$(find "$root" -maxdepth 0 -perm /022 -print -quit)" ]]
[[ -d "$live" && ! -L "$live" && -r "$root/.env" ]]
[[ ! -L "$root/.auto-deploy.lock" ]]
exec 9>"$root/.auto-deploy.lock"
flock -w 60 9
[[ ! -L "$previous" && ( ! -e "$previous" || -d "$previous" ) ]]
cd "$root"
id "$builder" >/dev/null
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)'

run_build() {
  runuser -u "$builder" -- env -i HOME=/var/lib/cofbuild USER="$builder" LOGNAME="$builder" \
    PATH="$PATH" LC_ALL=C CI=true GIT_TERMINAL_PROMPT=0 "$@"
}

stable_head() {
  run_build git ls-remote --exit-code "$repo" refs/heads/stable | cut -f1
}

check_health() {
  curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/api/health 2>/dev/null |
    node -e '
      let json = "";
      process.stdin.on("data", chunk => json += chunk);
      process.stdin.on("end", () => {
        try {
          const h = JSON.parse(json);
          if (h.status !== "ok" || h.runtime !== "production" ||
              h.database?.reachable !== true || h.schema?.ok !== true) process.exitCode = 1;
        } catch { process.exitCode = 1; }
      });'
}

wait_health() {
  local attempt
  for attempt in {1..15}; do
    if check_health; then return 0; fi
    sleep 2
  done
  return 1
}

checkout_state() {
  curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/api/subscription/offer 2>/dev/null |
    node -e '
      let json = "";
      process.stdin.on("data", chunk => json += chunk);
      process.stdin.on("end", () => {
        try {
          const value = JSON.parse(json).checkoutAvailable;
          if (typeof value !== "boolean") return (process.exitCode = 1);
          process.stdout.write(value ? "enabled" : "paused");
        } catch { process.exitCode = 1; }
      });'
}

head=$(stable_head)
if [[ "$head" != "$sha" ]]; then
  echo "Skipped superseded commit $sha; stable is now $head."
  exit 0
fi
if ! check_health; then
  echo 'Existing release is unhealthy; refusing automatic replacement. Diagnose manually.' >&2
  exit 1
fi
if [[ -f "$live/.cof-release-sha" && ! -L "$live/.cof-release-sha" &&
      "$(cat "$live/.cof-release-sha")" == "$sha" ]]; then
  echo "Already live: $sha"
  exit 0
fi

stage_root=$(mktemp -d "$root/.deploy-stage.XXXXXXXX")
chmod 0755 "$stage_root"
candidate="$stage_root/checkout"
rollback="$stage_root/rollback"
activated=0
stopping=0

cleanup() {
  local status=$?
  trap - EXIT HUP INT TERM
  if [[ "$activated" == 0 && -d "$rollback" ]]; then
    echo 'Rolling back to the last release.' >&2
    systemctl stop "$service" || true
    if [[ -e "$live" || -L "$live" ]]; then
      if ! mv -T -- "$live" "$stage_root/rejected"; then
        echo "Manual recovery required: previous tree retained at $rollback." >&2
        exit 1
      fi
    fi
    if mv -T -- "$rollback" "$live"; then
      systemctl start "$service" && wait_health || status=1
    else
      echo "Manual recovery required: previous tree retained at $rollback." >&2
      exit 1
    fi
  elif [[ "$stopping" == 1 && "$activated" == 0 ]]; then
    systemctl start "$service" && wait_health || status=1
  fi
  # The staged directory is unique, root-created, and never the live path.
  case "$stage_root" in
    "$root"/.deploy-stage.*) rm -rf -- "$stage_root" ;;
  esac
  exit "$status"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

install -d -m 0755 -o "$builder" -g "$builder" "$candidate"
run_build git clone --single-branch --branch stable --depth 1 "$repo" "$candidate"
[[ "$(run_build git -C "$candidate" rev-parse HEAD)" == "$sha" ]]
(
  cd "$candidate"
  # Never read the runtime .env or inject its secrets into a build.
  run_build env NODE_ENV=production DATABASE_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1536 \
    NUXT_PUBLIC_WEB_APP_URL=https://cof-board.com npm ci --include=dev --no-audit --no-fund
  run_build env DATABASE_DISABLED=1 npm run test:security
  # Nitro enumerates public assets at build time, not after compilation.
  [[ -d public && ! -L public && ! -e public/cof-release-sha.txt && ! -L public/cof-release-sha.txt ]]
  run_build bash -c 'printf "%s\n" "$1" > public/cof-release-sha.txt' _ "$sha"
  run_build env NODE_ENV=production DATABASE_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1536 \
    NUXT_PUBLIC_WEB_APP_URL=https://cof-board.com npm run build
  [[ -s .output/server/index.mjs && -d .output/public ]]
  [[ -f .output/public/cof-release-sha.txt && ! -L .output/public/cof-release-sha.txt && "$(cat .output/public/cof-release-sha.txt)" == "$sha" ]]
  [[ "$(run_build git rev-parse HEAD)" == "$sha" ]]
  run_build rm -rf -- "$candidate/node_modules" "$candidate/.nuxt"
)
# Seal the completed tree so later builds cannot change the active code.
# Never traverse symlinks while changing ownership, and reject a redirected bundle.
[[ -d "$candidate/.output" && ! -L "$candidate/.output" &&
   -d "$candidate/.output/server" && ! -L "$candidate/.output/server" &&
   -d "$candidate/.output/public" && ! -L "$candidate/.output/public" &&
   -f "$candidate/.output/server/index.mjs" && ! -L "$candidate/.output/server/index.mjs" ]]
runtime_user=$(systemctl show "$service" --property=User --value)
[[ -n "$runtime_user" && "$runtime_user" != root && "$runtime_user" != "$builder" ]]
chown -hR -- root:root "$candidate"
chmod -R go-w -- "$candidate"
runuser -u "$runtime_user" -- test -r "$candidate/.output/server/index.mjs"
printf '%s\n' "$sha" > "$stage_root/release-sha"
mv -T -- "$stage_root/release-sha" "$candidate/.cof-release-sha"

head=$(stable_head)
if [[ "$head" != "$sha" ]]; then
  echo "Skipped superseded build $sha; stable is now $head."
  exit 0
fi

if ! offer_before=$(checkout_state); then
  echo 'Could not verify existing checkout state; refusing automatic replacement.' >&2
  exit 1
fi
echo "Activating tested release $sha."
stopping=1
systemctl stop "$service"
mv -T -- "$live" "$rollback"
mv -T -- "$candidate" "$live"
systemctl start "$service"
if ! wait_health; then echo 'New service failed its production health check.' >&2; exit 1; fi
pid=$(systemctl show "$service" --property=MainPID --value)
if [[ ! "$pid" =~ ^[1-9][0-9]*$ ]] || [[ "$(readlink -f "/proc/$pid/cwd")" != "$live" ]]; then
  echo 'New service is not running from the expected release tree.' >&2; exit 1
fi
if [[ "$(cat "$live/.cof-release-sha")" != "$sha" ]]; then echo 'Local release marker mismatch.' >&2; exit 1; fi
if ! actual_sha=$(curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3000/cof-release-sha.txt) || [[ "$actual_sha" != "$sha" ]]; then
  echo 'New Nitro service did not serve the expected public release marker.' >&2; exit 1
fi
if [[ "$(checkout_state)" != "$offer_before" ]]; then
  echo 'Checkout availability changed unexpectedly; rolling back.' >&2
  exit 1
fi

activated=1
# Replace only the explicitly managed rollback slot, never manual backups.
if [[ -d "$previous" && ! -L "$previous" ]]; then
  if ! mv -T -- "$previous" "$stage_root/older"; then
    echo "Live release is healthy, but cannot rotate rollback slot: $rollback" >&2
    trap - EXIT HUP INT TERM
    exit 1
  fi
fi
if ! mv -T -- "$rollback" "$previous"; then
  echo "Live release is healthy, but rollback tree could not be moved: $rollback" >&2
  trap - EXIT HUP INT TERM
  exit 1
fi
echo "Live release: $sha"
