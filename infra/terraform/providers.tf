terraform {
  required_version = ">= 1.10.0"

  # Remote state so Jenkins builds share one state file.
  # Create the bucket and the S3 lockfile support before the first init.
  # Override any value with: terraform init -backend-config="bucket=..."
  backend "s3" {
    bucket       = "africapay-tfstate"
    key          = "infra/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.4"
    }
  }
}

provider "aws" {
  region = var.aws_region
}
