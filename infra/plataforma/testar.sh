#!/usr/bin/env bash
# Sobe a plataforma do zero, com dados descartáveis, e confere partida, atualização, backup
# e restauração. Usado no CI; localmente, só roda onde não há um .env.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ ! -e .env ] || { echo "ERRO: há um .env aqui. Rode em outra cópia do repositório." >&2; exit 1; }

export COMPOSE_PROJECT_NAME="aponti-teste-$$" PANEL_PORT="${PANEL_PORT:-18088}"
url="http://127.0.0.1:$PANEL_PORT"
backups=$(mktemp -d)

cleanup() {
  local code=$?
  [ "$code" -eq 0 ] || docker compose logs --tail 40 || true
  docker compose down --volumes --timeout 5 >/dev/null 2>&1 || true
  rm -rf .env "$backups"
  exit "$code"
}
trap cleanup EXIT

step() { printf '\n==> %s\n' "$*"; }
die() { printf 'FALHOU: %s\n' "$*" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
query() { docker compose exec -T db psql -U aponti -d aponti -tAc "$1"; }
expect() { [ "$2" = "$3" ] || die "$1: esperado '$3', veio '$2'"; }

step "Gera as chaves e sobe tudo"
./gerar-chaves.sh
sed -i "s|^BACKUP_DIR=.*|BACKUP_DIR=$backups|" .env
if ./gerar-chaves.sh 2>/dev/null; then die "gerar-chaves.sh sobrescreveu o .env"; fi
docker compose up -d --build --wait --quiet-pull

step "Painel e API respondem no mesmo endereço"
expect "painel" "$(status "$url/")" 200
expect "rota do painel" "$(status "$url/auth/verify?token=x")" 200
expect "API sem sessão" "$(status "$url/api/v1/apps")" 401
expect "documentação da API não exposta" "$(curl -s "$url/docs" | grep -ci swagger || true)" 0
expect "admin inicial" "$(query 'SELECT email FROM users')" admin@example.com
expect "processos da API com privilégio" "$(docker compose exec -T api id -u)" 10001
expect "banco publicado para fora" "$(docker compose ps --format '{{.Ports}}' db | grep -c -- '->' || true)" 0

step "A API volta depois que o banco reinicia e depois de ser recriada"
docker compose restart db >/dev/null
docker compose up -d --wait
login=(-X POST -H 'Content-Type: application/json' -d '{"email":"ninguem@example.com"}')
expect "login após reinício do banco" "$(status "${login[@]}" "$url/api/v1/auth/magic-link")" 200
docker compose up -d --wait --force-recreate --no-deps api
sleep 11 # validade do endereço da API no Nginx
expect "API recriada" "$(status "$url/api/v1/apps")" 401

step "Backup e restauração"
touch -d '30 days ago' "$backups/aponti-antigo-chave-0.dump" "$backups/outro.txt"
./backup.sh
file=$(ls "$backups"/aponti-2*.dump)
expect "permissão do backup" "$(stat -c %a "$file")" 600
[ ! -e "$backups/aponti-antigo-chave-0.dump" ] || die "o backup antigo não foi apagado"
[ -e "$backups/outro.txt" ] || die "apagou um arquivo que não é backup"

query "UPDATE users SET name = 'Mudou'" >/dev/null
if echo nao | ./restore.sh "$file"; then die "restaurou sem confirmação"; fi
head -c 2000 "$file" >"$backups/cortado-${file##*/aponti-}"
if echo RESTAURAR | ./restore.sh "$backups/cortado-${file##*/aponti-}"; then
  die "aceitou um arquivo cortado"
fi
expect "banco intacto após falha" "$(query 'SELECT name FROM users')" Mudou
expect "API no ar após falha" "$(status "$url/api/v1/apps")" 401

echo RESTAURAR | ./restore.sh "$file"
expect "dados restaurados" "$(query 'SELECT name FROM users')" Administrador
expect "API após restaurar" "$(status "$url/api/v1/apps")" 401

sed -i 's|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=outra|' .env
if echo RESTAURAR | ./restore.sh "$file"; then die "aceitou a chave errada"; fi

step "Tudo certo"
