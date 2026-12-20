data "aws_ami" "ubuntu_2404" {
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = "${var.project_name}-vpc" }
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "${var.project_name}-igw" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidr
  map_public_ip_on_launch = true
  tags                    = { Name = "${var.project_name}-public-subnet" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.igw.id
  }
  tags = { Name = "${var.project_name}-public-rt" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "k8s_nodes" {
  name        = "${var.project_name}-k8s-sg"
  description = "Security group for Kubernetes control plane & workers"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  # Jenkins on the CI/CD server runs Ansible over SSH to these nodes.
  ingress {
    from_port       = 22
    to_port         = 22
    protocol        = "tcp"
    security_groups = [aws_security_group.cicd_server.id]
  }
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 6443
    to_port     = 6443
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr, var.vpc_cidr]
  }
  ingress {
    from_port = 0
    to_port   = 0
    protocol  = "-1"
    self      = true
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "${var.project_name}-k8s-sg" }
}

resource "aws_security_group" "cicd_server" {
  name        = "${var.project_name}-cicd-sg"
  description = "Security group for Jenkins & SonarQube server"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  ingress {
    from_port   = 9000
    to_port     = 9000
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "${var.project_name}-cicd-sg" }
}

resource "aws_instance" "k8s_control" {
  ami                    = data.aws_ami.ubuntu_2404.id
  instance_type          = var.k8s_instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.k8s_nodes.id]
  key_name               = var.key_name

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
  }
  tags = { Name = "${var.project_name}-k8s-control" }
}

resource "aws_instance" "k8s_worker" {
  count                  = 2
  ami                    = data.aws_ami.ubuntu_2404.id
  instance_type          = var.k8s_instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.k8s_nodes.id]
  key_name               = var.key_name

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
  }
  tags = { Name = "${var.project_name}-k8s-worker-${count.index + 1}" }
}

resource "aws_instance" "cicd_server" {
  ami                    = data.aws_ami.ubuntu_2404.id
  instance_type          = var.cicd_instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.cicd_server.id]
  key_name               = var.key_name

  root_block_device {
    volume_size = 40
    volume_type = "gp3"
  }
  tags = { Name = "${var.project_name}-cicd-server" }
}

# Static public IPs (Elastic IPs). They stay the same across stop/start and
# instance replacement, so the addresses in inventory.ini do not change.
resource "aws_eip" "k8s_control" {
  domain = "vpc"
  tags   = { Name = "${var.project_name}-k8s-control-eip" }
}

resource "aws_eip_association" "k8s_control" {
  instance_id   = aws_instance.k8s_control.id
  allocation_id = aws_eip.k8s_control.id
}

resource "aws_eip" "k8s_worker" {
  count  = 2
  domain = "vpc"
  tags   = { Name = "${var.project_name}-k8s-worker-${count.index + 1}-eip" }
}

resource "aws_eip_association" "k8s_worker" {
  count         = 2
  instance_id   = aws_instance.k8s_worker[count.index].id
  allocation_id = aws_eip.k8s_worker[count.index].id
}

resource "aws_eip" "cicd_server" {
  domain = "vpc"
  tags   = { Name = "${var.project_name}-cicd-server-eip" }
}

resource "aws_eip_association" "cicd_server" {
  instance_id   = aws_instance.cicd_server.id
  allocation_id = aws_eip.cicd_server.id
}

# The Jenkins host is not managed by this stack, but its Elastic IP is.
resource "aws_eip" "jenkins" {
  count  = var.jenkins_instance_id == "" ? 0 : 1
  domain = "vpc"
  tags   = { Name = "${var.project_name}-jenkins-eip" }
}

resource "aws_eip_association" "jenkins" {
  count         = var.jenkins_instance_id == "" ? 0 : 1
  instance_id   = var.jenkins_instance_id
  allocation_id = aws_eip.jenkins[0].id
}
