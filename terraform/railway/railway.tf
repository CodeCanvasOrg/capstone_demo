# ------------------------------------------------------------------ Railway project
# Three services in one project, talking over Railway's private network:
#   web    : repo Dockerfile, default CMD (node bin/server.js), public domain
#   worker : repo Dockerfile, APP_ROLE=worker (node ace queue:work), runs migrations pre-deploy
#   redis  : redis image with a volume, private only (no public TCP proxy)
#
# web and worker have no source repo on purpose: Railway would otherwise deploy every push
# before CI passes. Code is shipped with `railway up --service <name>` (see README.md).
resource "railway_project" "main" {
  name         = local.name
  workspace_id = var.railway_workspace_id != "" ? var.railway_workspace_id : null

  default_environment = {
    name = "production"
  }
}

locals {
  railway_env_id = railway_project.main.default_environment.id
}

# ------------------------------------------------------------------ Redis (queue + rate limits)
resource "random_password" "redis" {
  length  = 40
  special = false
}

resource "railway_service" "redis" {
  name         = "redis"
  project_id   = railway_project.main.id
  source_image = var.redis_image

  # AOF persistence so queued jobs survive a restart; noeviction because queue data must
  # never be dropped. A new volume has a lost+found directory, which Redis refuses to share.
  # The password is alphanumeric (random_password, special = false), so it needs no quoting.
  start_command = "/bin/sh -c \"rm -rf /data/lost+found && exec docker-entrypoint.sh redis-server --requirepass $REDIS_PASSWORD --dir /data --appendonly yes --save 60 1 --maxmemory-policy noeviction\""

  volume = {
    name       = "redis-data"
    mount_path = "/data"
  }

  restart_policy_type = "ALWAYS"

  regions = [{
    region       = var.railway_region
    num_replicas = 1 # a volume can only be attached to one replica
  }]
}

resource "railway_variable_collection" "redis" {
  environment_id = local.railway_env_id
  service_id     = railway_service.redis.id

  variables = [{ name = "REDIS_PASSWORD", value = random_password.redis.result }]
}

# ------------------------------------------------------------------ web (AdonisJS HTTP server)
resource "railway_service" "web" {
  name       = "web"
  project_id = railway_project.main.id

  dockerfile_path = "Dockerfile"

  # Railway ignores the Dockerfile HEALTHCHECK; this gates each deploy instead.
  healthcheck_path    = "/health/live"
  healthcheck_timeout = 120
  restart_policy_type = "ON_FAILURE"

  regions = [{
    region       = var.railway_region
    num_replicas = var.web_replicas
  }]
}

resource "railway_service_domain" "web" {
  environment_id = local.railway_env_id
  service_id     = railway_service.web.id
  subdomain      = var.railway_subdomain != "" ? var.railway_subdomain : local.name
  target_port    = 3333
}

resource "railway_custom_domain" "web" {
  count = var.domain_name != "" ? 1 : 0

  environment_id = local.railway_env_id
  service_id     = railway_service.web.id
  domain         = var.domain_name
  target_port    = 3333
}

resource "railway_variable_collection" "web" {
  environment_id = local.railway_env_id
  service_id     = railway_service.web.id

  variables = [for k, v in local.web_env : { name = k, value = v }]
}

# ------------------------------------------------------------------ worker (queue)
resource "railway_service" "worker" {
  name       = "worker"
  project_id = railway_project.main.id

  dockerfile_path = "Dockerfile"

  # Runs once per worker deploy, with the direct (non-pooled) Neon connection.
  # Deploy the worker before web so the schema is migrated first.
  predeploy_command   = "node ace migration:run --force"
  restart_policy_type = "ALWAYS"

  regions = [{
    region       = var.railway_region
    num_replicas = var.worker_replicas
  }]
}

resource "railway_variable_collection" "worker" {
  environment_id = local.railway_env_id
  service_id     = railway_service.worker.id

  variables = [for k, v in local.worker_env : { name = k, value = v }]
}
