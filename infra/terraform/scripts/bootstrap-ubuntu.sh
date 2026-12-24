#!/usr/bin/env bash
# Prepara uma VPS Ubuntu 24.04 para receber deploys da plataforma.
# Pode ser executado de novo sem efeito colateral. Normalmente quem chama é o Terraform:
#   DEPLOY_USER=deploy DEPLOY_PUBLIC_KEY='ssh-ed25519 ...' SSH_PORT=22 \
#     SITE_SCRIPT=aponti-site.sh ACME_EMAIL= bash bootstrap-ubuntu.sh
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

log() { printf '\n==> %s\n' "$*"; }
fail() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

# Em uma VPS recém-criada, o próprio sistema pode estar usando o apt.
apt_get() { apt-get -o DPkg::Lock::Timeout=300 -qq "$@"; }

check_system() {
  [ "$(id -u)" -eq 0 ] || fail "Execute como root ou com sudo."
  # shellcheck source=/dev/null
  . /etc/os-release
  [ "$ID $VERSION_ID" = "ubuntu 24.04" ] || fail "Requer Ubuntu 24.04; este é $PRETTY_NAME."
  local package
  for package in docker.io podman-docker; do
    # Trocar o Docker de um servidor em uso derrubaria os containers dele.
    if [ "$(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null)" = installed ]; then
      fail "O pacote $package conflita com o Docker oficial. Remova-o antes de continuar."
    fi
  done
}

install_packages() {
  log "Instalando Nginx, Certbot, UFW e utilitários"
  apt_get update
  # update-notifier-common informa as atualizações pendentes que a plataforma mostra.
  apt_get install -y ca-certificates certbot curl nginx sudo ufw update-notifier-common

  log "Instalando Docker Engine e Compose"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc]" \
    "https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    >/etc/apt/sources.list.d/docker.list
  apt_get update
  apt_get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin \
    docker-compose-plugin
  systemctl enable --now docker nginx
}

create_deploy_user() {
  log "Configurando o usuário $DEPLOY_USER"
  if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
    # Sem senha definida: só entra com a chave SSH.
    useradd --create-home --shell /bin/bash "$DEPLOY_USER"
  fi
  usermod -aG docker "$DEPLOY_USER"

  local home group keys
  home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
  group=$(id -gn "$DEPLOY_USER")
  keys="$home/.ssh/authorized_keys"
  install -d -m 0700 -o "$DEPLOY_USER" -g "$group" "$home/.ssh"
  touch "$keys"
  if ! grep -qxF "$DEPLOY_PUBLIC_KEY" "$keys"; then
    # A quebra de linha antes evita emendar em uma última linha incompleta.
    [ -z "$(tail -c1 "$keys")" ] || echo >>"$keys"
    printf '%s\n' "$DEPLOY_PUBLIC_KEY" >>"$keys"
  fi
  chown "$DEPLOY_USER:$group" "$keys"
  chmod 0600 "$keys"
}

configure_sites() {
  log "Preparando a publicação de domínios com HTTPS"
  install -m 0755 -o root -g root "$SITE_SCRIPT" /usr/local/sbin/aponti-site
  install -d -m 0755 /etc/aponti /var/www/aponti-acme
  printf '%s' "$ACME_EMAIL" >/etc/aponti/acme-email

  # O domínio mais longo permitido (253) não cabe no tamanho padrão do Nginx.
  cat >/etc/nginx/conf.d/aponti.conf <<'EOF'
server_names_hash_bucket_size 512;
map $http_upgrade $aponti_connection {
    default upgrade;
    '' close;
}
EOF
  nginx -t
  systemctl reload nginx
  # Renova os certificados duas vezes por dia, quando estão perto de vencer.
  systemctl enable --now certbot.timer

  # O usuário de deploy só ganha este comando, que confere os próprios argumentos.
  local rule=/etc/sudoers.d/aponti-site
  printf '%s ALL=(root) NOPASSWD: /usr/local/sbin/aponti-site\n' "$DEPLOY_USER" >"$rule.tmp"
  chmod 0440 "$rule.tmp"
  visudo -cqf "$rule.tmp" || fail "Regra do sudo inválida."
  mv "$rule.tmp" "$rule"
}

configure_firewall() {
  log "Configurando o firewall"
  local port
  # Inclui as portas em que o sshd realmente escuta, para não perder o acesso à VPS.
  for port in "$SSH_PORT" $(sshd -T 2>/dev/null | awk '$1 == "port" {print $2}'); do
    ufw allow "$port/tcp"
  done
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw default deny incoming
  ufw default allow outgoing
  ufw --force enable
}

# Em função, para o bash ler o arquivo inteiro antes de executar.
main() {
  : "${DEPLOY_USER:?}" "${DEPLOY_PUBLIC_KEY:?}" "${SSH_PORT:?}" "${SITE_SCRIPT:?}"
  : "${ACME_EMAIL=}"
  check_system
  install_packages
  create_deploy_user
  configure_sites
  configure_firewall
  log "Servidor pronto"
  docker --version
  docker compose version
  nginx -v
}

main "$@"
