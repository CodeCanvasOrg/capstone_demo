# Environment shared by the Railway web and worker services.
# Names match .env.example / start/env.ts; see .env.production.example at the repo root.
locals {
  use_resend = var.resend_api_key != ""

  app_url = var.domain_name != "" ? "https://${var.domain_name}" : "https://${railway_service_domain.web.domain}"
  app_key = var.app_key != "" ? var.app_key : random_password.app_key.result

  shared_env = merge({
    NODE_ENV       = "production"
    HOST           = "0.0.0.0"
    PORT           = "3333"
    TZ             = "UTC"
    LOG_LEVEL      = var.log_level
    APP_NAME       = var.app_name
    APP_URL        = local.app_url
    APP_KEY        = local.app_key
    SESSION_DRIVER = "cookie"

    # Informational; the app connects with DB_URL (set per service below).
    DB_HOST     = neon_project.main.database_host
    DB_PORT     = "5432"
    DB_USER     = neon_project.main.database_user
    DB_PASSWORD = neon_project.main.database_password
    DB_DATABASE = neon_project.main.database_name

    # Neon Object Storage through the app's S3 driver (path-style).
    DRIVE_DISK           = "s3"
    S3_REGION            = local.neon_storage.region
    S3_BUCKET            = var.uploads_bucket_name
    S3_ENDPOINT          = local.neon_storage.s3_endpoint
    S3_ACCESS_KEY_ID     = restapi_object.storage_credential.id
    S3_SECRET_ACCESS_KEY = local.storage_credential.s3_secret_access_key

    # Railway Redis over the private network (<service>.railway.internal). Plain TCP: the
    # private network is WireGuard-encrypted and the service has no public endpoint.
    QUEUE_DRIVER   = "redis"
    REDIS_HOST     = "${railway_service.redis.name}.railway.internal"
    REDIS_PORT     = "6379"
    REDIS_PASSWORD = random_password.redis.result
    REDIS_TLS      = "false"
    LIMITER_STORE  = "redis"

    OPENROUTER_API_KEY         = var.openrouter_api_key
    OPENROUTER_MODEL           = var.openrouter_model
    OPENROUTER_EMBEDDING_MODEL = var.openrouter_embedding_model
    EMBEDDING_PROVIDER         = "openrouter"
    RAG_PIPELINE_VERSION       = var.rag_pipeline_version
    RAG_EMBEDDING_DIMENSIONS   = tostring(var.rag_embedding_dimensions)
    CONTEXTUALIZER             = "off"
    GENERATION_FORMAT          = var.generation_format
    PDF_EXTRACTOR              = var.pdf_extractor

    MAIL_MAILER       = local.use_resend ? "resend" : "smtp"
    MAIL_FROM_NAME    = var.mail_from_name
    MAIL_FROM_ADDRESS = var.mail_from_address
    }, local.use_resend ? { RESEND_API_KEY = var.resend_api_key } : merge({
      SMTP_HOST     = var.smtp_host
      SMTP_PORT     = tostring(var.smtp_port)
      SMTP_SECURE   = tostring(var.smtp_secure)
      SMTP_USERNAME = var.smtp_username
  }, var.smtp_password != "" ? { SMTP_PASSWORD = var.smtp_password } : {}), var.extra_env)

  web_env = merge(local.shared_env, {
    DB_URL = local.db_url_pooled
    # Railway's edge proxy sets X-Forwarded-For; rate limits key on the real client IP.
    TRUST_PROXY = "true"
    CSP_ENFORCE = tostring(var.csp_enforce)
  })

  worker_env = merge(local.shared_env, {
    DB_URL   = local.db_url_direct
    APP_ROLE = "worker" # docker/entrypoint.sh runs `queue:work` for documents,mail plus a separate renders worker (PDF export)
    # Railway's default is 0 s: the old worker is SIGKILLed right after SIGTERM. The lease
    # hand-back in app/services/workspaces/active_leases.ts waits this value minus 10 s.
    RAILWAY_DEPLOYMENT_DRAINING_SECONDS = "120"
  })
}

check "mail_transport" {
  assert {
    condition     = var.resend_api_key != "" || var.smtp_host != ""
    error_message = "Set resend_api_key (recommended on Railway) or smtp_host, or the app has no way to send mail."
  }
}
