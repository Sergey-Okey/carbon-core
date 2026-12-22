#!/usr/bin/env bash
# Install as root-owned /usr/local/sbin/cof-deploy-poll. No GitHub secrets.
set -Eeuo pipefail
export PATH=/opt/node-v22.22.3-linux-x64/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C
umask 077
[[ "$EUID" == 0 && "$#" == 0 ]] || exit 2
repo=https://github.com/Sergey-Okey/carbon-core.git
api=https://api.github.com/repos/Sergey-Okey/carbon-core
live=/var/www/cof-board/app/.cof-release-sha
launcher=/usr/local/sbin/cof-deploy-stable
[[ -f "$launcher" && ! -L "$launcher" && "$(stat -c '%u' "$launcher")" == 0 && -z "$(find "$launcher" -perm /022 -print -quit)" ]]
sha=$(runuser -u cofbuild -- env -i HOME=/var/lib/cofbuild USER=cofbuild PATH="$PATH" LC_ALL=C GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code "$repo" refs/heads/stable | cut -f1)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
# When the exact stable SHA is already live, do not call the GitHub API.
if [[ -f "$live" && ! -L "$live" && "$(cat "$live")" == "$sha" ]]; then exit 0; fi
github() {
  curl --proto '=https' --tlsv1.2 --fail --silent --show-error --max-time 15     -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28'     -H 'User-Agent: COF-Board-production-poll' "$1"
}
run=$(github "$api/actions/workflows/deploy-production.yml/runs?branch=stable&event=push&head_sha=$sha&status=success&per_page=5" |
  node -e '
    const expected=process.argv[1]; let s="";
    process.stdin.on("data", c=>s+=c);
    process.stdin.on("end",()=>{
      const runs=JSON.parse(s).workflow_runs;
      if (!Array.isArray(runs)) process.exit(1);
      const r=runs.find(x=>x.head_sha===expected&&x.head_branch==="stable"&&x.event==="push"&&x.conclusion==="success"&&x.status==="completed"&&x.head_repository?.full_name==="Sergey-Okey/carbon-core"&&Number.isSafeInteger(x.id));
      if(r) process.stdout.write(String(r.id));
    });' "$sha")
if [[ -z "$run" ]]; then exit 0; fi
[[ "$run" =~ ^[0-9]+$ ]]
if ! github "$api/actions/runs/$run/jobs?filter=latest&per_page=100" | node -e '
  let s=""; process.stdin.on("data", c=>s+=c);
  process.stdin.on("end",()=>{
    const jobs=JSON.parse(s).jobs;
    if (!Array.isArray(jobs)||!jobs.some(x=>x.name==="quality"&&x.status==="completed"&&x.conclusion==="success")) process.exitCode=1;
  });'; then exit 0; fi
# The separate root-owned launcher rechecks stable, builds without secrets, and rolls back on failed health.
exec "$launcher" "$sha"
