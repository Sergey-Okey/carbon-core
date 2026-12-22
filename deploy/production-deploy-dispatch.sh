#!/usr/bin/env bash
# Forced command for the single-purpose cofdeploy SSH key.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
if [[ "${SSH_ORIGINAL_COMMAND:-}" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  exec sudo -n /usr/local/sbin/cof-deploy-stable "${BASH_REMATCH[1]}"
fi
echo 'This SSH account can deploy only an exact stable SHA.' >&2
exit 2
