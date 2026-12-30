output "server_registration" {
  description = "Dados para cadastrar a VPS na plataforma, junto com a chave privada do usuário de deploy."
  value = {
    host     = var.host
    ssh_port = var.ssh_port
    ssh_user = var.deploy_user
  }

  depends_on = [terraform_data.bootstrap]
}
