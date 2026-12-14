output "k8s_control_public_ip" {
  value = aws_instance.k8s_control.public_ip
}

output "k8s_worker_public_ips" {
  value = aws_instance.k8s_worker[*].public_ip
}

output "cicd_server_public_ip" {
  value = aws_instance.cicd_server.public_ip
}

resource "local_file" "ansible_inventory" {
  filename = "${path.module}/../ansible/inventory.ini"
  content  = <<-EOT
    [k8s_control]
    ${aws_instance.k8s_control.public_ip} private_ip=${aws_instance.k8s_control.private_ip}

    [k8s_workers]
    %{for ip in aws_instance.k8s_worker~}
    ${ip.public_ip} private_ip=${ip.private_ip}
    %{endfor~}

    [cicd]
    ${aws_instance.cicd_server.public_ip}

    [all:vars]
    ansible_user=ubuntu
    ansible_ssh_private_key_file=~/.ssh/${var.key_name}.pem
  EOT
}
