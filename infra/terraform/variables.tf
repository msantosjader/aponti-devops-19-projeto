variable "host" {
  description = "IP ou nome da VPS."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9.:-]+$", var.host))
    error_message = "Informe um IP ou nome de servidor, sem usuário nem porta."
  }
}

variable "ssh_port" {
  description = "Porta SSH da VPS. Fica liberada no firewall."
  type        = number
  default     = 22

  validation {
    condition     = var.ssh_port >= 1 && var.ssh_port <= 65535 && floor(var.ssh_port) == var.ssh_port
    error_message = "A porta deve ser um número inteiro entre 1 e 65535."
  }
}

variable "ssh_user" {
  description = "Usuário para o bootstrap: root ou um com sudo sem senha."
  type        = string
  default     = "root"
}

variable "ssh_private_key_path" {
  description = "Caminho da chave privada desse usuário. Sem valor, usa o ssh-agent (necessário para chaves com senha)."
  type        = string
  default     = null
}

variable "ssh_host_key" {
  description = "Chave pública ECDSA do servidor, para confirmar a identidade dele. Sem valor, a identidade não é conferida."
  type        = string
  default     = null

  # O Terraform negocia a chave ECDSA; com a ED25519, a conexão seria sempre recusada.
  validation {
    condition     = var.ssh_host_key == null || can(regex("^ecdsa-sha2-nistp256 [A-Za-z0-9+/]+={0,2}", var.ssh_host_key))
    error_message = "Use o conteúdo de /etc/ssh/ssh_host_ecdsa_key.pub do servidor."
  }
}

variable "deploy_user" {
  description = "Usuário que a plataforma usa nos deploys."
  type        = string
  default     = "deploy"

  validation {
    condition     = can(regex("^[a-z][a-z0-9_-]{0,31}$", var.deploy_user)) && var.deploy_user != "root"
    error_message = "Use letras minúsculas, números, _ ou -, começando por letra. Não pode ser root."
  }
}

variable "deploy_public_key" {
  description = "Chave pública da plataforma. A privada correspondente é cadastrada no painel."
  type        = string

  validation {
    condition     = can(regex("^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)) [A-Za-z0-9+/]+={0,2}( [A-Za-z0-9@._-]+)?$", trimspace(var.deploy_public_key)))
    error_message = "Informe o conteúdo do arquivo .pub, em uma linha. Nunca a chave privada."
  }
}

variable "acme_email" {
  description = "E-mail da conta no Let's Encrypt, que emite os certificados. Opcional."
  type        = string
  default     = ""

  validation {
    condition     = can(regex("^([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)?$", var.acme_email))
    error_message = "Informe um e-mail válido ou deixe vazio."
  }
}
