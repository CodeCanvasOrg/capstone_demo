#!/usr/bin/env bash
# Upload the current checkout to one Railway service and wait until that deployment is live.
#
#   deploy/scripts/railway-deploy.sh <service> [timeout-seconds]
#
# `railway up --ci` returns once the build finishes, before the pre-deploy command (migrations)
# and the healthcheck have run. This waits for the deployment itself: SUCCESS means the worker's
# migrations ran and the web service passed /health/live. Used by .github/workflows/deploy-railway.yml.
#
# Needs the Railway CLI, jq, and either RAILWAY_TOKEN (project token) or a linked project.
set -euo pipefail

service="${1:?usage: railway-deploy.sh <service> [timeout-seconds]}"
timeout="${2:-1500}"

# Newest deployment of the service. The JSON is a list, newest first (accept {deployments: [...]} too).
latest() {
  railway deployment list --service "$service" --limit 1 --json \
    | jq -r --arg f "$1" '(if type == "array" then . else .deployments end) | .[0][$f] // empty'
}

before="$(latest id || true)"
echo "Uploading to service '$service' (previous deployment: ${before:-none})"
railway up --detach --service "$service"

deadline=$(( $(date +%s) + timeout ))
id=""
while :; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Timed out after ${timeout}s waiting for '$service' (deployment ${id:-not started})."
    exit 1
  fi
  sleep 10
  id="$(latest id || true)"
  if [ -z "$id" ] || [ "$id" = "$before" ]; then
    echo "Waiting for the new '$service' deployment to appear..."
    continue
  fi
  status="$(latest status || true)"
  echo "$service deployment $id: ${status:-unknown}"
  case "$status" in
    SUCCESS)
      exit 0 ;;
    FAILED | CRASHED | REMOVED | SKIPPED)
      echo "::error::Railway deployment $id of '$service' ended as $status. Logs: railway logs --deployment $id"
      railway logs --deployment "$id" 2>/dev/null | tail -n 100 || true
      exit 1 ;;
  esac
done
