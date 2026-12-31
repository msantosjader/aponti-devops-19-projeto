# Prepara uma VPS Ubuntu 24.04 que já existe, em qualquer provedor, por SSH,
# usando OpenTofu (MPL-2.0, open source). Não cria servidores nem usa provedor de nuvem.

terraform {
  required_version = ">= 1.4.0"
}

resource "terraform_data" "bootstrap" {
  # Mudar o script ou qualquer valor abaixo executa o bootstrap de novo.
  triggers_replace = {
    host              = var.host
    ssh_port          = var.ssh_port
    deploy_user       = var.deploy_user
    deploy_public_key = trimspace(var.deploy_public_key)
    acme_email        = var.acme_email
    script_sha256     = filesha256("${path.module}/scripts/bootstrap-ubuntu.sh")
    site_sha256       = filesha256("${path.module}/scripts/aponti-site.sh")
  }

  connection {
    type        = "ssh"
    host        = var.host
    port        = var.ssh_port
    user        = var.ssh_user
    private_key = var.ssh_private_key_path == null ? null : file(pathexpand(var.ssh_private_key_path))
    agent       = var.ssh_private_key_path == null
    host_key    = var.ssh_host_key
    timeout     = "2m"
  }

  # Caminho relativo: vai para a pasta pessoal, onde outro usuário não pode trocá-lo.
  provisioner "file" {
    source      = "${path.module}/scripts/bootstrap-ubuntu.sh"
    destination = "aponti-bootstrap.sh"
  }

  provisioner "file" {
    source      = "${path.module}/scripts/aponti-site.sh"
    destination = "aponti-site.sh"
  }

  provisioner "remote-exec" {
    inline = [
      "set -e",
      "trap 'rm -f \"$HOME/aponti-bootstrap.sh\" \"$HOME/aponti-site.sh\"' EXIT",
      "if [ \"$(id -u)\" -eq 0 ]; then sudo=; else sudo='sudo -n'; fi",
      "$sudo env DEPLOY_USER='${var.deploy_user}' DEPLOY_PUBLIC_KEY='${trimspace(var.deploy_public_key)}' SSH_PORT='${var.ssh_port}' ACME_EMAIL='${var.acme_email}' SITE_SCRIPT=\"$HOME/aponti-site.sh\" bash \"$HOME/aponti-bootstrap.sh\"",
    ]
  }
}
