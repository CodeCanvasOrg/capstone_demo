# ------------------------------------------------------------------ general
variable "project_name" {
  description = "Used to name the Railway project, the Neon project and the storage credential."
  type        = string
  default     = "capstone"
}

variable "environment" {
  type    = string
  default = "prod"
}

# ------------------------------------------------------------------ Railway (web, worker, Redis)
variable "railway_workspace_id" {
  description = "Railway workspace ID. Empty = the token's default workspace."
  type        = string
  default     = ""
}

variable "railway_region" {
  description = "Region for every Railway service. us-east4-eqdc4a (Virginia) sits next to Neon aws-us-east-1."
  type        = string
  default     = "us-east4-eqdc4a"
}

variable "railway_subdomain" {
  description = "Subdomain of the web service's <subdomain>.up.railway.app domain. Must be free on Railway. Empty = <project_name>-<environment>."
  type        = string
  default     = ""
}

variable "domain_name" {
  description = "Custom domain for the app (e.g. app.example.com). Empty = use the .up.railway.app domain."
  type        = string
  default     = ""
}

variable "web_replicas" {
  description = "Web replicas. Sessions are cookies and rate limits live in Redis, so more than one is safe."
  type        = number
  default     = 1
}

variable "worker_replicas" {
  description = "Queue worker replicas (each runs 5 jobs at a time, see config/queue.ts)."
  type        = number
  default     = 1
}

variable "redis_image" {
  description = "Docker image for the Redis service. Pin a version: a major upgrade can change the data format."
  type        = string
  default     = "redis:7.4-alpine"
}

# ------------------------------------------------------------------ Neon (Postgres + pgvector + Object Storage)
variable "neon_api_key" {
  description = "Neon API key (set TF_VAR_neon_api_key). Used by the Neon provider and for the Object Storage REST calls."
  type        = string
  sensitive   = true
}

variable "neon_region" {
  description = "Must support Object Storage: aws-us-east-1 | aws-us-east-2 | aws-eu-central-1 | aws-ap-southeast-1."
  type        = string
  default     = "aws-us-east-1"
}

variable "neon_org_id" {
  description = "Neon organization ID. Required if your Neon API key belongs to an organization."
  type        = string
  default     = ""
}

variable "db_name" {
  type    = string
  default = "capstone"
}

variable "db_username" {
  type    = string
  default = "capstone"
}

variable "neon_history_retention_seconds" {
  description = "Point-in-time restore window. Free plan max 21600 (6 h); paid plans allow more (e.g. 86400)."
  type        = number
  default     = 21600
}

variable "neon_min_cu" {
  type    = number
  default = 0.25
}

variable "neon_max_cu" {
  type    = number
  default = 2
}

variable "uploads_bucket_name" {
  description = "Name of the private Neon bucket for uploads and generated files."
  type        = string
  default     = "uploads"
}

# ------------------------------------------------------------------ app
variable "app_name" {
  type    = string
  default = "CodeCanvas"
}

variable "app_key" {
  description = "APP_KEY. Leave empty to generate one (stored in state). Changing it logs everyone out."
  type        = string
  default     = ""
  sensitive   = true
}

variable "log_level" {
  type    = string
  default = "info"
}

variable "csp_enforce" {
  description = "false = Content-Security-Policy-Report-Only; set true once the browser console is clean."
  type        = bool
  default     = false
}

# ------------------------------------------------------------------ third-party credentials
variable "openrouter_api_key" {
  type      = string
  sensitive = true
}

# ------------------------------------------------------------------ mail (Resend API or SMTP)
# Railway blocks outbound SMTP on Free/Trial/Hobby plans, so set resend_api_key there.
# With resend_api_key set, mail goes through Resend's HTTPS API (MAIL_MAILER=resend) and the
# smtp_* inputs are ignored; otherwise SMTP is used and smtp_host is required.
variable "resend_api_key" {
  description = "Resend API key (re_...). Non-empty = send mail through Resend's HTTPS API."
  type        = string
  default     = ""
  sensitive   = true
}

variable "smtp_host" {
  description = "SMTP host. Required unless resend_api_key is set. Needs the Railway Pro plan."
  type        = string
  default     = ""
}

variable "smtp_port" {
  type    = number
  default = 587
}

variable "smtp_secure" {
  description = "true for implicit TLS (port 465); false for STARTTLS (587)."
  type        = bool
  default     = false
}

variable "smtp_username" {
  type    = string
  default = ""
}

variable "smtp_password" {
  type      = string
  default   = ""
  sensitive = true
}

variable "mail_from_name" {
  type    = string
  default = "HumbleBeeAI"
}

variable "mail_from_address" {
  type = string
}

# ------------------------------------------------------------------ AI / RAG tuning
variable "openrouter_model" {
  type    = string
  default = "anthropic/claude-haiku-5.5"
}

variable "openrouter_embedding_model" {
  type    = string
  default = "perplexity/pplx-embed-v1-4b"
}

variable "rag_embedding_dimensions" {
  type    = number
  default = 1024
}

variable "rag_pipeline_version" {
  type    = string
  default = "2"
}

variable "pdf_extractor" {
  description = "PDF_EXTRACTOR for web and worker (pymupdf | pdf-parse). Both run the Docker image, which ships PyMuPDF."
  type        = string
  default     = "pdf-parse"
}

variable "generation_format" {
  description = "branded | legacy"
  type        = string
  default     = "branded"
}

variable "extra_env" {
  description = "Additional plain environment variables for both web and worker."
  type        = map(string)
  default     = {}
}
