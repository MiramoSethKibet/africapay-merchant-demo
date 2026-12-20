variable "aws_region" {
  description = "AWS Region (e.g. eu-north-1 Stockholm or af-south-1 Cape Town)"
  type        = string
  default     = "eu-north-1"
}

variable "project_name" {
  type    = string
  default = "africapay"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "public_subnet_cidr" {
  type    = string
  default = "10.20.1.0/24"
}

variable "key_name" {
  description = "Existing AWS EC2 Key Pair name for SSH"
  type        = string
}

variable "admin_cidr" {
  description = "Your public IP CIDR for SSH/Jenkins/SonarQube (e.g. 102.0.0.0/8 or x.x.x.x/32)"
  type        = string
  default     = "0.0.0.0/0"
}

variable "k8s_instance_type" {
  description = "Must be a Free Tier eligible type in this account (e.g. c7i-flex.large or t3.small)"
  type        = string
  default     = "c7i-flex.large"
}

variable "cicd_instance_type" {
  description = "Must be a Free Tier eligible type in this account (e.g. c7i-flex.large or t3.small)"
  type        = string
  default     = "c7i-flex.large"
}

variable "jenkins_instance_id" {
  description = "Existing Jenkins EC2 instance ID to attach a static Elastic IP to. Leave empty to skip."
  type        = string
  default     = "i-00aa5c47f8a1fd82f"
}
