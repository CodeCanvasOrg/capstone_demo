terraform {
  required_version = ">= 1.6"

  required_providers {
    neon = {
      source  = "kislerdm/neon"
      version = "~> 0.9"
    }
    railway = {
      source  = "terraform-community-providers/railway"
      version = "~> 0.6"
    }
    restapi = {
      source  = "Mastercard/restapi"
      version = "~> 2.0"
    }
    http = {
      source  = "hashicorp/http"
      version = "~> 3.4"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

# Credentials come from environment variables so nothing secret sits in tfvars:
#   RAILWAY_TOKEN, TF_VAR_neon_api_key.
provider "neon" {
  api_key = var.neon_api_key
}

# The Neon provider has no resources for Object Storage yet, so the bucket and its S3
# credential are managed through the Neon REST API directly (see storage.tf).
provider "restapi" {
  uri                   = "https://console.neon.tech/api/v2"
  create_returns_object = true
  headers = {
    Authorization = "Bearer ${var.neon_api_key}"
    Content-Type  = "application/json"
    Accept        = "application/json"
  }
}

provider "railway" {}
