output "app_url" {
  description = "APP_URL the app was configured with."
  value       = local.app_url
}

output "railway_domain" {
  description = "The web service's Railway domain (works even when a custom domain is set)."
  value       = "https://${railway_service_domain.web.domain}"
}

output "domain_dns" {
  description = "DNS records to create at your DNS provider for the custom domain."
  value = var.domain_name != "" ? {
    cname        = "CNAME ${railway_custom_domain.web[0].host_label} -> ${railway_custom_domain.web[0].dns_record_value}"
    verification = "TXT ${railway_custom_domain.web[0].verification_host_label} -> ${railway_custom_domain.web[0].verification_record_value}"
  } : null
}

output "railway_project_id" {
  value = railway_project.main.id
}

output "railway_environment_id" {
  value = local.railway_env_id
}

output "railway_service_ids" {
  value = {
    web    = railway_service.web.id
    worker = railway_service.worker.id
    redis  = railway_service.redis.id
  }
}

output "neon_project_id" {
  value = neon_project.main.id
}

output "database_url_direct" {
  description = "Direct Neon connection string (for running migrations or psql by hand)."
  value       = local.db_url_direct
  sensitive   = true
}

output "uploads_bucket" {
  value = var.uploads_bucket_name
}

output "storage_s3_endpoint" {
  value = local.neon_storage.s3_endpoint
}
