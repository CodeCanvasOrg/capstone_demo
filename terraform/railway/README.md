> **Reference example only.** This Railway + Neon stack, `terraform/vercel` (Vercel + Railway + Neon + Upstash)
> and the AWS (ECS Fargate) stack in `terraform/` are examples of managed deployments. The app is one
> Docker image and runs anywhere. For a plain Linux server see `deploy/compose/`.

# Infrastructure: Railway + Neon (Terraform)

| Piece             | Where                                  | Notes                                                           |
| ----------------- | -------------------------------------- | --------------------------------------------------------------- |
| Web (AdonisJS)    | Railway service `web` (repo Dockerfile) | default CMD; public `*.up.railway.app` domain + optional custom domain; healthcheck `/health/live` |
| Queue worker      | Railway service `worker` (repo Dockerfile) | `APP_ROLE=worker`; runs migrations as a pre-deploy step        |
| Redis (queue, rate limits) | Railway service `redis` (`redis:7.4-alpine`) | volume at `/data`, AOF on, `noeviction`, password auth; private network only |
| Postgres+pgvector | Neon                                   | web uses the pooler, worker and migrations use a direct connection |
| Uploads           | Neon Object Storage                    | private bucket + scoped S3 credential, via the Neon API          |

The services reach Redis at `redis.railway.internal:6379` over Railway's private network. The app's
Redis client looks up IPv4 addresses only. Railway private names have IPv4 addresses in environments
created after 2025-10-16, and every environment this stack creates is that new. The AWS and Vercel stacks are independent: use one of them.

## Prerequisites

- `RAILWAY_TOKEN` (an account or workspace token, not a project token) and `TF_VAR_neon_api_key`
  exported. `.env.example` lists them, together with every input as `TF_VAR_*`.
- The Neon org has access to Object Storage, and `neon_region` is a region that supports it.

## Deploy

```bash
cd terraform/railway
cp .env.example .env                 # fill in; git-ignored (or terraform.tfvars.example -> terraform.tfvars)
set -a; . ./.env; set +a
terraform init
terraform apply                      # Neon project + bucket, Railway project, 3 services, env vars
terraform output domain_dns          # with a custom domain: create these records at your DNS provider
```

Redis starts straight away because it runs an image. `web` and `worker` have no source repo, so they
stay empty until code is uploaded, either by CI or by hand.

## CI/CD (GitHub Actions)

`.github/workflows/deploy-railway.yml` deploys on push to `main` (or a manual run): it reruns
`ci.yml`, deploys `worker` and waits for it to be live (its pre-deploy step runs the migrations), then
deploys `web` and waits for Railway's `/health/live` check. Waiting is done by
`deploy/scripts/railway-deploy.sh`, because `railway up --ci` returns once the build finishes,
before migrations or the healthcheck.

One-time setup in the GitHub repo:

| Where | Name | Value |
| --- | --- | --- |
| Repository variable | `DEPLOY_TARGET` | `railway`: push deploys go to this stack, and `deploy.yml` (Vercel stack) skips itself |
| `production-railway` environment, secret | `RAILWAY_TOKEN` | project token for this project's `production` environment (Railway → Project → Settings → Tokens) |
| `production-railway` environment, variable | `APP_URL` | optional; `terraform output -raw app_url`, shown as the deployment link |

Without `DEPLOY_TARGET=railway`, push deploys still go through `deploy.yml`. Manual runs of either
workflow always deploy. Both share one concurrency group, so they never overlap.

## Manual deploy

From the repo root, worker first so migrations land before the new web code:

```bash
railway link --project "$(terraform -chdir=terraform/railway output -raw railway_project_id)" --environment production
deploy/scripts/railway-deploy.sh worker
deploy/scripts/railway-deploy.sh web
```

## Terraform state (local)

State lives in `terraform/railway/terraform.tfstate` (git-ignored). It holds secrets in plain text:
`APP_KEY`, the Neon password, the storage key and the Redis password. Back it up somewhere private
and encrypted, and only run `terraform apply` from one machine. Use an encrypted remote backend for
anything shared.

## Notes

- **Migrations** run in the worker's pre-deploy step, over the direct Neon connection.
- **Redis persistence**: AOF with `--save 60 1`, on a Railway volume. A volume attaches to one replica
  only, so Redis is a single instance. Railway volume backups can be turned on in the dashboard.
- **No upload cap from the platform**: unlike Vercel, Railway doesn't limit request bodies to 4.5 MB,
  so `config/bodyparser.ts` (20 MB) is the limit. Collection PDF export (Python) works on web too.
- **Graceful worker shutdown**: `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=120` gives in-flight jobs time to
  hand back their leases on redeploy.
- **Neon Object Storage** bucket and credential endpoints are Beta and the Neon provider doesn't cover
  them, so `storage.tf` calls the REST API (Mastercard/restapi). Destroying the bucket requires it to be
  empty first. Buckets branch with the database.
- `railway_subdomain` must be free across all of Railway; apply fails if it is taken.
