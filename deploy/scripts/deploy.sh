#!/usr/bin/env bash
# Deploy/upgrade the compose stack: update code or image, build, migrate, up -d, wait for health.
#   deploy/scripts/deploy.sh               # git pull + build + migrate + up
#   PULL_IMAGE=1 deploy/scripts/deploy.sh  # prebuilt APP_IMAGE from a registry instead of git+build
# Env: ENV_FILE, PROFILES (default "bundled proxy"; e.g. "proxy" for managed data services),
#      HEALTH_TIMEOUT (seconds, 180).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/deploy/compose/docker-compose.prod.yml"
ENV_FILE="${ENV_FILE:-$ROOT/deploy/compose/.env.prod}"
PROFILES="${PROFILES:-bundled proxy}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"

[ -f "$ENV_FILE" ] || { echo "missing $ENV_FILE (copy .env.prod.example and edit it)" >&2; exit 1; }
# --env-file controls Compose interpolation only. The service env_file must point
# at the same file, including when ENV_FILE is supplied relative to the caller.
ENV_FILE="$(cd "$(dirname "$ENV_FILE")" && pwd)/$(basename "$ENV_FILE")"
export APP_ENV_FILE="$ENV_FILE"

args=(-f "$COMPOSE_FILE" --env-file "$ENV_FILE")
for p in $PROFILES; do args+=(--profile "$p"); done
compose() { docker compose "${args[@]}" "$@"; }

cd "$ROOT"
# Capture the image actually deployed, including when APP_IMAGE comes from ENV_FILE.
# Preserve it before either pulling or building can move its tag.
prev_container="$(compose ps -q web)"
prev_image=''
if [ -n "$prev_container" ]; then
  prev_image="$(docker inspect -f '{{.Image}}' "$prev_container")"
  docker tag "$prev_image" capstone-app:previous
fi

rollback_hint() {
  if [ -z "$prev_image" ]; then
    echo "No previous deployed web image was found; no image rollback is available."
    return
  fi
  echo "Image rollback (only if the previous app supports the migrated schema):"
  printf '  APP_IMAGE=capstone-app:previous APP_ENV_FILE=%q docker compose' "$ENV_FILE"
  printf ' %q' "${args[@]}"
  printf ' up -d --no-build --pull never --no-deps web worker\n'
  echo "This uses the saved local image without Git, rebuilding, pulling or rerunning migrations."
  echo "Migrations are forward-only; restore a coordinated DB backup if schema changes require it."
}

if [ "${PULL_IMAGE:-0}" = "1" ]; then
  compose pull web
else
  git pull --ff-only
  compose build
fi

echo "==> starting data services"
data_services="$(compose config --services | grep -E '^(postgres|redis|minio|minio-init)$' | tr '\n' ' ' || true)"
[ -z "$data_services" ] || compose up -d --no-recreate $data_services

echo "==> running migrations"
compose run --rm migrate

echo "==> starting web, worker and proxy"
compose up -d --remove-orphans

echo "==> waiting for web to become healthy (max ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q web)" 2>/dev/null)" = "healthy" ]; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "web did not become healthy; recent logs:" >&2
    compose logs --tail=50 web >&2
    rollback_hint >&2
    exit 1
  fi
  sleep 3
done

echo "Deployed $(git rev-parse --short HEAD 2>/dev/null || echo image). Stack:"
compose ps
rollback_hint
