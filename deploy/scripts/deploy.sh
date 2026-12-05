#!/usr/bin/env bash
# Deploy/upgrade the compose stack: update code or image, build, migrate, up -d, wait for health.
#   deploy/scripts/deploy.sh               # git pull + build + migrate + up
#   PULL_IMAGE=1 deploy/scripts/deploy.sh  # prebuilt APP_IMAGE from a registry instead of git+build
# Env: ENV_FILE, PROFILES (default "bundled proxy"; e.g. "proxy" for managed data services),
#      HEALTH_URL (default http://127.0.0.1:3333 via the web container), HEALTH_TIMEOUT (seconds, 180).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/deploy/compose/docker-compose.prod.yml"
ENV_FILE="${ENV_FILE:-$ROOT/deploy/compose/.env.prod}"
PROFILES="${PROFILES:-bundled proxy}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"

[ -f "$ENV_FILE" ] || { echo "missing $ENV_FILE (copy .env.prod.example and edit it)" >&2; exit 1; }

args=(-f "$COMPOSE_FILE" --env-file "$ENV_FILE")
for p in $PROFILES; do args+=(--profile "$p"); done
compose() { docker compose "${args[@]}" "$@"; }

cd "$ROOT"
prev_rev="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
prev_image="$(docker image inspect -f '{{.Id}}' "${APP_IMAGE:-capstone-app:latest}" 2>/dev/null || true)"

if [ "${PULL_IMAGE:-0}" = "1" ]; then
  compose pull web
else
  git pull --ff-only
  # Keep the previous image reachable for rollback before the tag moves.
  [ -n "$prev_image" ] && docker tag "$prev_image" capstone-app:previous || true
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
    echo "ROLLBACK: git checkout $prev_rev && docker tag capstone-app:previous capstone-app:latest && $0   (migrations are forward-only; restore a DB backup if one introduced breaking schema changes)" >&2
    exit 1
  fi
  sleep 3
done

echo "Deployed $(git rev-parse --short HEAD 2>/dev/null || echo image). Stack:"
compose ps
echo "Rollback hint: git checkout $prev_rev, then re-run this script (previous image tagged capstone-app:previous;"
echo "migrations are forward-only, so take deploy/scripts/backup-postgres.sh before releases with schema changes)."
