locals {
  name = "${var.project_name}-${var.environment}"
}

# ------------------------------------------------------------------ Neon Postgres (pgvector)
# The `vector` extension is created by the app's migrations (Neon ships pgvector).
# Neon Object Storage (storage.tf) lives on this project's default branch, so neon_region must
# be one that supports it.
resource "neon_project" "main" {
  name       = local.name
  org_id     = var.neon_org_id != "" ? var.neon_org_id : null
  region_id  = var.neon_region
  pg_version = 17

  history_retention_seconds = var.neon_history_retention_seconds

  branch {
    name          = "main"
    database_name = var.db_name
    role_name     = var.db_username
  }

  primary_compute {
    autoscaling_limit_min_cu = var.neon_min_cu
    autoscaling_limit_max_cu = var.neon_max_cu
  }
}

locals {
  db_password = urlencode(neon_project.main.database_password)
  # Web replicas go through Neon's PgBouncer pooler so scaling them out can't exhaust connections.
  db_url_pooled = "postgres://${neon_project.main.database_user}:${local.db_password}@${neon_project.main.database_host_pooler}/${neon_project.main.database_name}?sslmode=require"
  # Worker + migrations use a direct connection (session features, advisory locks).
  db_url_direct = "postgres://${neon_project.main.database_user}:${local.db_password}@${neon_project.main.database_host}/${neon_project.main.database_name}?sslmode=require"
}

resource "random_password" "app_key" {
  length  = 48
  special = false
}
