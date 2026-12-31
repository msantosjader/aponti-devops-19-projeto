#!/usr/bin/env bash
# Cria o .env com senhas e chaves novas. Nunca altera um .env que já existe.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
umask 077
[ ! -e .env ] || { echo "ERRO: o .env já existe. Trocar a ENCRYPTION_KEY inutiliza os segredos do banco." >&2; exit 1; }

sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 32)|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 48)|" \
  -e "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_')|" \
  .env.example >.env
echo "Arquivo .env criado. Preencha o domínio, o admin e o SMTP."
