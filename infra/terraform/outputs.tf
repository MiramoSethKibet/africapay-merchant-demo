output "k8s_control_public_ip" {
  value = aws_eip.k8s_control.public_ip
}

output "k8s_worker_public_ips" {
  value = aws_eip.k8s_worker[*].public_ip
}

output "cicd_server_public_ip" {
  value = aws_eip.cicd_server.public_ip
}

output "jenkins_public_ip" {
  value = one(aws_eip.jenkins[*].public_ip)
}

output "site_url" {
  description = "Public HTTP URL of the published AfricaPay site"
  value       = "http://${aws_eip.k8s_control.public_ip}"
}

resource "local_file" "ansible_inventory" {
  filename = "${path.module}/../ansible/inventory.ini"
  content  = <<-EOT
    [k8s_control]
    ${aws_eip.k8s_control.public_ip} private_ip=${aws_instance.k8s_control.private_ip}

    [k8s_workers]
    %{for idx, eip in aws_eip.k8s_worker~}
    ${eip.public_ip} private_ip=${aws_instance.k8s_worker[idx].private_ip}
    %{endfor~}

    [cicd]
    ${aws_eip.cicd_server.public_ip}

    [all:vars]
    ansible_user=ubuntu
  EOT
}
