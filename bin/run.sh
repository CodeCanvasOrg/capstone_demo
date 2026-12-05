#!/usr/bin/env bash
#
# One-command local bootstrap: preflight, .env, deps, docker services, python worker,
# Playwright, migrations, then the web dev server and queue worker together.
# Idempotent: safe to re-run. See `./bin/run.sh --help`.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# ---------------------------------------------------------------- output helpers
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  C_RED=$'\033[31m'; C_GRN=$'\033[32m'; C_YEL=$'\033[33m'; C_BLU=$'\033[34m'
  C_CYN=$'\033[36m'; C_MAG=$'\033[35m'; C_DIM=$'\033[2m'; C_RST=$'\033[0m'
else
  C_RED=''; C_GRN=''; C_YEL=''; C_BLU=''; C_CYN=''; C_MAG=''; C_DIM=''; C_RST=''
fi
info() { printf '%s==>%s %s\n' "$C_BLU" "$C_RST" "$*"; }
ok()   { printf '%s ok%s  %s\n' "$C_GRN" "$C_RST" "$*"; }
warn() { printf '%swarn%s %s\n' "$C_YEL" "$C_RST" "$*" >&2; }
err()  { printf '%s err%s %s\n' "$C_RED" "$C_RST" "$*" >&2; }
die()  { err "$*"; exit 1; }

usage() {
  cat <<USAGE
Usage: ./bin/run.sh [options]

Gets everything running for local development: .env, dependencies, Docker services
(Postgres+pgvector, Redis, Mailpit, S3Mock), Python PDF worker, Playwright Chromium,
migrations, then the web dev server and the queue worker together (Ctrl+C stops both).

Options:
  --seed          Run the seed commands after migrations
  --no-docker     Do not manage Docker; use externally provided services
  --no-worker     Start only the web dev server (no queue worker)
  --skip-install  Skip 'bun install', Python setup and Playwright install
  --check         Run preflight and service health checks only, then report
  --down          Stop the Docker services (docker compose down) and exit
  --reset         Stop the services AND delete their volumes (asks y/N first), then exit
  -h, --help      Show this help
USAGE
}

# ---------------------------------------------------------------- flags
SEED=0; NO_DOCKER=0; NO_WORKER=0; SKIP_INSTALL=0; CHECK=0; DOWN=0; RESET=0
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --seed) SEED=1 ;;
    --no-docker) NO_DOCKER=1 ;;
    --no-worker) NO_WORKER=1 ;;
    --skip-install) SKIP_INSTALL=1 ;;
    --check) CHECK=1 ;;
    --down) DOWN=1 ;;
    --reset) RESET=1 ;;
    *) usage >&2; die "Unknown option: $arg" ;;
  esac
done

# ---------------------------------------------------------------- .env helpers
# get_env KEY -> value from .env (last assignment wins; quotes and inline comments stripped)
get_env() {
  local line
  line="$(grep -E "^[[:space:]]*$1=" .env 2>/dev/null | tail -n1 || true)"
  line="${line#*=}"
  line="$(printf '%s' "$line" | sed -E 's/[[:space:]]+#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/')"
  printf '%s' "$line"
}

# set_env KEY VALUE -> append or fill in KEY only when it is missing or empty. Never overwrites.
set_env_if_empty() {
  local key="$1" value="$2"
  if grep -qE "^[[:space:]]*$key=" .env; then
    if [ -z "$(get_env "$key")" ]; then
      local tmp; tmp="$(mktemp)"
      awk -v k="$key" -v v="$value" 'BEGIN{done=0} $0 ~ "^[ \t]*" k "=" && !done {print k "=" v; done=1; next} {print}' .env >"$tmp"
      cat "$tmp" >.env; rm -f "$tmp"
      ok "$key was empty in .env; set it for local development"
    fi
  else
    printf '%s=%s\n' "$key" "$value" >>.env
    ok "$key was missing from .env; added it"
  fi
}

# force_env KEY VALUE -> rewrite KEY (only used right after .env is first created from the example)
force_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  awk -v k="$key" -v v="$value" 'BEGIN{done=0} $0 ~ "^" k "=" && !done {print k "=" v; done=1; next} {print}' .env >"$tmp"
  grep -qE "^$key=" "$tmp" || printf '%s=%s\n' "$key" "$value" >>"$tmp"
  cat "$tmp" >.env; rm -f "$tmp"
}

# ---------------------------------------------------------------- docker compose
COMPOSE=()
detect_compose() {
  if docker compose version >/dev/null 2>&1; then
    COMPOSE=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    COMPOSE=(docker-compose)
  else
    return 1
  fi
}

docker_help() {
  err "Docker with the Compose plugin (v2) is required but was not found or is not running."
  cat >&2 <<HELP
  Install Docker (this script will not install it for you):
    macOS:        https://docs.docker.com/desktop/setup/install/mac-install/  (or: brew install --cask docker)
    Linux:        https://docs.docker.com/engine/install/  (then: https://docs.docker.com/compose/install/linux/)
    WSL2:         install Docker Desktop for Windows with WSL integration enabled,
                  https://docs.docker.com/desktop/features/wsl/
  Already have Docker services elsewhere? Re-run with --no-docker.
HELP
  exit 1
}

# ---------------------------------------------------------------- --down / --reset
if [ "$DOWN" = 1 ] || [ "$RESET" = 1 ]; then
  command -v docker >/dev/null 2>&1 || docker_help
  detect_compose || docker_help
  if [ "$RESET" = 1 ]; then
    warn "--reset deletes the Docker volumes (Postgres data, S3Mock files) for this project."
    read -r -p "Really stop services and DELETE all local data? [y/N] " answer </dev/tty || answer=""
    case "$answer" in
      y|Y|yes|YES) "${COMPOSE[@]}" down -v ;;
      *) info "Aborted; nothing was changed."; exit 0 ;;
    esac
    ok "Services stopped and volumes removed. Run ./bin/run.sh to start fresh."
  else
    "${COMPOSE[@]}" down
    ok "Services stopped (volumes kept)."
  fi
  exit 0
fi

# ---------------------------------------------------------------- 1. preflight
info "Preflight checks"

export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

command -v curl >/dev/null 2>&1 || die "curl is required. Install it with your package manager (apt install curl / brew install curl)."
ok "curl"

if ! command -v bun >/dev/null 2>&1; then
  if [ "$CHECK" = 1 ]; then
    err "bun is not installed (a normal run installs it from https://bun.sh)."; PREFLIGHT_FAIL=1
  else
    warn "bun is not installed; installing from https://bun.sh ..."
    curl -fsSL https://bun.sh/install | bash
    export PATH="$BUN_INSTALL/bin:$PATH"
    command -v bun >/dev/null 2>&1 || die "Bun installation failed or could not be found on PATH."
  fi
fi
command -v bun >/dev/null 2>&1 && ok "bun $(bun --version)"

command -v node >/dev/null 2>&1 || die "Node.js >= 24 is required (the AdonisJS CLI runs on node). Install it from https://nodejs.org or with nvm."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 24 ] || die "Node.js >= 24 is required (found $(node --version))."
ok "node $(node --version)"

if [ "$NO_DOCKER" = 0 ]; then
  command -v docker >/dev/null 2>&1 || docker_help
  docker info >/dev/null 2>&1 || docker_help
  detect_compose || docker_help
  ok "docker ($("${COMPOSE[@]}" version --short 2>/dev/null || echo compose))"
else
  warn "--no-docker: expecting Postgres, Redis, S3 and SMTP to be provided externally."
fi

if ! command -v uv >/dev/null 2>&1; then
  if [ "$CHECK" = 1 ]; then
    err "uv is not installed (a normal run installs it from https://astral.sh/uv)."; PREFLIGHT_FAIL=1
  else
    warn "uv is not installed; installing with the official installer ..."
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
    command -v uv >/dev/null 2>&1 || die "uv installation failed or could not be found on PATH."
  fi
fi
command -v uv >/dev/null 2>&1 && ok "uv $(uv --version | awk '{print $2}')"

# ---------------------------------------------------------------- 2. dependencies (before .env so `node ace` works)
if [ "$CHECK" = 1 ]; then
  :
elif [ "$SKIP_INSTALL" = 0 ]; then
  info "Installing dependencies (bun install --frozen-lockfile)"
  if ! bun install --frozen-lockfile; then
    warn "Lockfile does not match package.json; falling back to 'bun install' (bun.lock will be updated)."
    bun install
  fi
else
  warn "--skip-install: skipping dependency, Python and Playwright setup."
fi

# ---------------------------------------------------------------- 3. .env
info "Environment (.env)"
FRESH_ENV=0
if [ ! -f .env ]; then
  [ -f .env.example ] || die ".env.example not found in $ROOT"
  if [ "$CHECK" = 1 ]; then
    err ".env is missing (a normal run copies it from .env.example)."; PREFLIGHT_FAIL=1
  else
    cp .env.example .env
    FRESH_ENV=1
    ok "Created .env from .env.example"
  fi
fi

if [ -f .env ]; then
  if [ "$CHECK" = 0 ]; then
    if [ "$FRESH_ENV" = 1 ]; then
      # A new .env copied from the example: point it at the docker-compose.yml services.
      force_env DB_PORT 55433
      force_env DB_USER postgres
      force_env DB_PASSWORD capstone_test
      force_env DB_DATABASE capstone_tenancy_dev
      force_env DB_URL 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_DATABASE}'
      force_env REDIS_PORT 6380
      force_env SMTP_PORT 1025
    fi
    # Existing values are never overwritten; only missing/empty ones are filled.
    set_env_if_empty REDIS_PASSWORD capstone_redis
    set_env_if_empty S3_ACCESS_KEY_ID test
    set_env_if_empty S3_SECRET_ACCESS_KEY test
    set_env_if_empty S3_BUCKET capstone
    set_env_if_empty S3_ENDPOINT http://127.0.0.1:9090
    if [ -z "$(get_env APP_KEY)" ]; then
      info "Generating APP_KEY"
      node ace generate:key --force >/dev/null 2>&1 || true
      if [ -z "$(get_env APP_KEY)" ]; then
        KEY="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))')"
        set_env_if_empty APP_KEY "$KEY"
      else
        ok "APP_KEY generated"
      fi
    fi
    if [ -z "$(get_env OPENROUTER_API_KEY)" ]; then
      set_env_if_empty OPENROUTER_API_KEY sk-or-local-placeholder
      warn "OPENROUTER_API_KEY is a placeholder: AI generation and embeddings will fail until you set a real key in .env."
    fi
  fi
  ok ".env ready"
fi

PORT="$(get_env PORT)"; PORT="${PORT:-3333}"
DB_PORT_V="$(get_env DB_PORT)"; DB_PORT_V="${DB_PORT_V:-55433}"
REDIS_PORT_V="$(get_env REDIS_PORT)"; REDIS_PORT_V="${REDIS_PORT_V:-6380}"
REDIS_PASSWORD_V="$(get_env REDIS_PASSWORD)"
S3_ENDPOINT_V="$(get_env S3_ENDPOINT)"; S3_ENDPOINT_V="${S3_ENDPOINT_V:-http://127.0.0.1:9090}"
export REDIS_PASSWORD="$REDIS_PASSWORD_V"   # docker compose interpolation

# ---------------------------------------------------------------- health checks
wait_for() { # wait_for NAME TIMEOUT_SECONDS COMMAND...
  local name="$1" timeout="$2"; shift 2
  local i=0
  while ! "$@" >/dev/null 2>&1; do
    i=$((i + 1))
    if [ "$i" -ge "$timeout" ]; then err "$name did not become ready within ${timeout}s"; return 1; fi
    sleep 1
  done
  ok "$name ready"
}

check_postgres() {
  if [ "$NO_DOCKER" = 0 ]; then "${COMPOSE[@]}" exec -T postgres pg_isready -U postgres
  else command -v pg_isready >/dev/null 2>&1 && pg_isready -h 127.0.0.1 -p "$DB_PORT_V" || (exec 3<>"/dev/tcp/127.0.0.1/$DB_PORT_V"); fi
}
# redis_ping: AUTH (if a password is set) + PING over a raw TCP socket, so no redis-cli is needed.
redis_ping() {
  local reply
  exec 3<>"/dev/tcp/127.0.0.1/$REDIS_PORT_V" || return 1
  if [ -n "$REDIS_PASSWORD_V" ]; then
    printf 'AUTH %s\r\nPING\r\n' "$REDIS_PASSWORD_V" >&3
  else
    printf 'PING\r\n' >&3
  fi
  # Bash's timed read also works on macOS, where GNU timeout is not installed.
  reply=''
  local line reads=1
  [ -z "$REDIS_PASSWORD_V" ] || reads=2
  while [ "$reads" -gt 0 ]; do
    if ! IFS= read -r -t 3 line <&3; then
      exec 3<&- 3>&-
      return 1
    fi
    reply+="$line"
    reads=$((reads - 1))
  done
  exec 3<&- 3>&-
  case "$reply" in *PONG*) ;; *) return 1 ;; esac
  case "$reply" in *-ERR*|*WRONGPASS*|*NOAUTH*) return 1 ;; esac
}
check_redis() { redis_ping; }
check_s3() { curl -s -o /dev/null --max-time 3 "$S3_ENDPOINT_V/"; }
check_mailpit() { curl -fsS -o /dev/null --max-time 3 "http://localhost:8025/readyz"; }

service_health() { # reports each service; returns non-zero if any is down
  local failed=0
  check_postgres >/dev/null 2>&1 && ok "Postgres (:$DB_PORT_V)" || { err "Postgres not reachable (:$DB_PORT_V)"; failed=1; }
  check_redis >/dev/null 2>&1 && ok "Redis (:$REDIS_PORT_V, auth ok)" || { err "Redis not reachable/auth failed (:$REDIS_PORT_V)"; failed=1; }
  check_s3 && ok "S3Mock ($S3_ENDPOINT_V)" || { err "S3Mock not reachable ($S3_ENDPOINT_V)"; failed=1; }
  check_mailpit && ok "Mailpit (http://localhost:8025)" || { err "Mailpit not reachable (http://localhost:8025)"; failed=1; }
  return "$failed"
}

# ---------------------------------------------------------------- --check
if [ "$CHECK" = 1 ]; then
  info "Service health"
  HEALTH_FAIL=0
  service_health || HEALTH_FAIL=1
  if [ -d node_modules ]; then ok "node_modules present"; else warn "node_modules missing (run ./bin/run.sh)"; fi
  if [ "${PREFLIGHT_FAIL:-0}" = 1 ] || [ "$HEALTH_FAIL" = 1 ]; then
    err "Check finished with problems."; exit 1
  fi
  ok "All checks passed."
  exit 0
fi

# ---------------------------------------------------------------- 4. docker services
if [ "$NO_DOCKER" = 0 ]; then
  info "Starting Docker services"
  "${COMPOSE[@]}" up -d --wait --wait-timeout 120 || warn "'up --wait' reported a problem; checking services individually."
fi
info "Waiting for services"
wait_for "Postgres" 60 check_postgres || die "Postgres is not available on :$DB_PORT_V."
wait_for "Redis" 30 check_redis || die "Redis is not available on :$REDIS_PORT_V (check REDIS_PASSWORD in .env matches the running container)."
wait_for "S3Mock" 60 check_s3 || die "S3Mock is not available at $S3_ENDPOINT_V."
wait_for "Mailpit" 30 check_mailpit || die "Mailpit is not available on :8025."

# ---------------------------------------------------------------- 5. python worker + playwright
if [ "$SKIP_INSTALL" = 0 ]; then
  info "Setting up the Python PDF worker"
  bun run python:setup

  info "Checking Playwright Chromium"
  if compgen -G "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}/chromium-*" >/dev/null 2>&1 \
     || compgen -G "$HOME/Library/Caches/ms-playwright/chromium-*" >/dev/null 2>&1; then
    ok "Chromium already installed"
  else
    bunx playwright install chromium
  fi
fi

# ---------------------------------------------------------------- 6. migrations / seed
info "Running migrations"
node ace migration:run

if [ "$SEED" = 1 ]; then
  info "Seeding"
  if [ -d database/seeders ]; then node ace db:seed; fi
  node ace portfolio:template:seed --no-previews || warn "Template seeding failed (re-run later: node ace portfolio:template:seed)."
fi

# ---------------------------------------------------------------- 7. run web + worker
PIDS=()
STOPPING=0
cleanup() {
  [ "$STOPPING" = 1 ] && return
  STOPPING=1
  trap - INT TERM
  echo
  info "Shutting down..."
  local pid
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  sleep 1
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -KILL -- "-$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  ok "Stopped. Docker services keep running (./bin/run.sh --down to stop them)."
}
trap 'cleanup; exit 130' INT TERM
trap cleanup EXIT

# start_prefixed LABEL COLOR CMD... runs the command in its own process group with prefixed output
start_prefixed() {
  local label="$1" color="$2"; shift 2
  set -m
  (
    "$@" 2>&1 | while IFS= read -r line; do printf '%s[%s]%s %s\n' "$color" "$label" "$C_RST" "$line"; done
  ) &
  PIDS+=("$!")
  set +m
}

echo
info "Summary"
printf '  App:        http://localhost:%s\n' "$PORT"
printf '  Mailpit UI: http://localhost:8025\n'
printf '  S3Mock:     %s (bucket %s)\n' "$S3_ENDPOINT_V" "$(get_env S3_BUCKET)"
printf '  Postgres:   127.0.0.1:%s   Redis: 127.0.0.1:%s\n' "$DB_PORT_V" "$REDIS_PORT_V"
printf '%s  Press Ctrl+C to stop%s\n\n' "$C_DIM" "$C_RST"

start_prefixed web "$C_CYN" bun run dev
if [ "$NO_WORKER" = 0 ]; then
  start_prefixed worker "$C_MAG" bun run queue:work
fi

# Exit when any child exits (then the EXIT trap stops the rest). Polling also works
# with macOS's Bash 3, which has no wait -n, and preserves a failed child's status.
while :; do
  for pid in "${PIDS[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      set +e
      wait "$pid"
      STATUS=$?
      set -e
      break 2
    fi
  done
  sleep 1
done
[ "$STOPPING" = 1 ] || warn "A process exited (status $STATUS); stopping the rest."
exit "$STATUS"
