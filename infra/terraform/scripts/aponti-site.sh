#!/usr/bin/env bash
# Publica ou remove o domínio de um ambiente no Nginx da VPS, com HTTPS.
# O bootstrap instala este arquivo em /usr/local/sbin/aponti-site e autoriza o usuário de
# deploy a executá-lo com sudo. Por rodar como root, nada do que recebe é usado sem conferir.
#   aponti-site publish <projeto> <domínio> <porta>
#   aponti-site remove <projeto>
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C.UTF-8
umask 022

SITES=/etc/nginx/conf.d
WEBROOT=/var/www/aponti-acme
EMAIL_FILE=/etc/aponti/acme-email

# A plataforma mostra ao usuário a última linha "ERRO:".
fail() {
  printf 'ERRO: %s\n' "$*"
  exit 1
}

matches() { [[ $1 =~ $2 ]] || fail "Valor inválido: $3."; }

reload_nginx() {
  local output
  output=$({ nginx -t && nginx -s reload; } 2>&1) || {
    printf '%s\n' "$output"
    return 1
  }
}

challenge_location() {
  cat <<EOF
    listen 80;
    listen [::]:80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ {
        root $WEBROOT;
        default_type text/plain;
    }
EOF
}

site_config() {
  cat <<EOF
# Gerado pela plataforma; mudanças manuais são perdidas no próximo deploy.
server {
$(challenge_location)
    location / {
        return 301 https://$domain\$request_uri;
    }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $domain;

    ssl_certificate /etc/letsencrypt/live/$name/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$name/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:aponti:10m;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_http_version 1.1;
        proxy_set_header Host $domain;
        proxy_set_header X-Forwarded-Host $domain;
        proxy_set_header X-Forwarded-Proto https;
        # Substitui o que o cliente enviou: não há outro proxy na frente deste.
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$aponti_connection;
        proxy_read_timeout 300s;
    }
}
EOF
}

request_certificate() {
  local output contact=(--register-unsafely-without-email)
  [ ! -s "$EMAIL_FILE" ] || contact=(--email "$(cat "$EMAIL_FILE")" --no-eff-email)
  # Se o certificado ainda vale para este domínio, o certbot não faz nada.
  if ! output=$(certbot certonly --non-interactive --agree-tos "${contact[@]}" \
    --webroot --webroot-path "$WEBROOT" --cert-name "$name" --domain "$domain" \
    --keep-until-expiring --renew-with-new-domains \
    --deploy-hook "nginx -s reload" 2>&1); then
    printf '%s\n' "$output"
    fail "O certificado de $domain não foi emitido. Confira se o DNS aponta para esta VPS e se" \
      "as portas 80 e 443 estão abertas no provedor."
  fi
}

publish() {
  local other
  other=$(grep -lxF "    server_name $domain;" "$SITES"/aponti-*.conf 2>/dev/null |
    grep -vxF "$site" | head -n1) || true
  if [ -n "$other" ]; then
    other=$(basename "$other" .conf)
    fail "O domínio $domain ainda está publicado por ${other#aponti-}. Publique antes o novo" \
      "domínio daquele ambiente."
  fi
  # Evita gastar o limite de tentativas do Let's Encrypt à toa.
  getent ahosts "$domain" >/dev/null || fail "O domínio $domain ainda não existe no DNS."

  mkdir -p "$WEBROOT"
  if ! grep -qxF "    server_name $domain;" "$site" 2>/dev/null; then
    # Domínio novo: responde só à validação. O site atual, se houver, segue no ar.
    trap 'rm -f "$challenge"; reload_nginx' EXIT
    printf 'server {\n%s\n    location / {\n        return 404;\n    }\n}\n' \
      "$(challenge_location)" >"$challenge"
    reload_nginx || fail "A configuração do Nginx desta VPS tem erro."
  fi
  request_certificate

  local previous
  previous=$(mktemp)
  [ ! -f "$site" ] || cp "$site" "$previous"
  rm -f "$challenge"
  site_config >"$site"
  if ! reload_nginx; then
    if [ -s "$previous" ]; then cp "$previous" "$site"; else rm -f "$site"; fi
    rm -f "$previous"
    fail "A configuração do Nginx desta VPS tem erro. O domínio não foi alterado."
  fi
  rm -f "$previous"
  trap - EXIT
  echo "Domínio publicado: https://$domain"
}

remove() {
  if [ -f "$site" ]; then
    rm -f "$site"
    reload_nginx || fail "A configuração do Nginx desta VPS tem erro."
  fi
  if [ -f "/etc/letsencrypt/renewal/$name.conf" ]; then
    certbot delete --non-interactive --cert-name "$name" >/dev/null 2>&1 ||
      fail "Não foi possível apagar o certificado."
  fi
}

main() {
  [ "$(id -u)" -eq 0 ] || fail "Execute com sudo."
  local action=${1:-} project=${2:-}
  matches "$project" '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' "projeto"
  name="aponti-$project"
  site="$SITES/$name.conf"
  challenge="$SITES/$name.acme.conf"

  # Dois deploys ao mesmo tempo não podem mexer juntos no Nginx.
  exec 9>/run/lock/aponti-site.lock
  flock -w 300 9 || fail "Outra publicação está em andamento nesta VPS. Tente de novo."

  case "$action" in
    publish)
      domain=${3:-} port=${4:-}
      matches "$domain" '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' \
        "domínio"
      [ "${#domain}" -le 253 ] || fail "Valor inválido: domínio."
      matches "$port" '^[1-9][0-9]{0,4}$' "porta"
      publish
      ;;
    remove) remove ;;
    *) fail "Uso: aponti-site publish <projeto> <domínio> <porta> | remove <projeto>" ;;
  esac
}

main "$@"
