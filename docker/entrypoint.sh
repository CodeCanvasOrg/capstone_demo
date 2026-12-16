#!/bin/sh
# APP_ROLE=worker runs the queue worker instead of the image's default command
# (used by the Railway worker in terraform/vercel, which can't override CMD per role).
# Optionally apply migrations before starting a role. Leave RUN_MIGRATIONS unset
# on workers and when migrations run as a separate one-off task.
set -e
if [ "${APP_ROLE:-}" = "worker" ]; then
  # PDF/web exports get their own worker process: a queue worker has one shared concurrency
  # pool, so long generation/ingest jobs (10-20 min) on `documents` could otherwise occupy
  # every slot and leave an export "queued" forever. The restart loop keeps it alive; tini -g
  # (see Dockerfile) forwards termination signals to it as well. Set RENDER_WORKER=inline to
  # run everything in one process instead (renders then take the first free slot).
  if [ "${RENDER_WORKER:-separate}" = "inline" ]; then
    set -- node ace queue:work --queue=renders,documents,mail
  else
    (
      while true; do
        node ace queue:work --queue=renders --concurrency="${RENDER_CONCURRENCY:-2}" || true
        sleep 5
      done
    ) &
    set -- node ace queue:work --queue=documents,mail
  fi
fi
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "Running database migrations..."
  node ace migration:run --force
fi
exec "$@"
