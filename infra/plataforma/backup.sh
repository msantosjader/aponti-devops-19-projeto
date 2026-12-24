#!/usr/bin/env bash
# Salva o banco da plataforma em um arquivo e apaga os antigos.
# A ENCRYPTION_KEY não vai junto: quem pegar o arquivo não consegue abrir os segredos.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
# shellcheck source=comum.sh
. ./comum.sh
umask 077

dir=$(setting BACKUP_DIR /var/backups/aponti)
days=$(setting BACKUP_DAYS 14)
[[ $days =~ ^[1-9][0-9]*$ ]] || fail "BACKUP_DAYS precisa ser um número de dias, a partir de 1."
[ -d "$dir" ] && [ -w "$dir" ] || fail "A pasta $dir não existe ou não aceita gravação."

file="$dir/aponti-$(date -u +%Y%m%d-%H%M%S)-chave-$(key_id).dump"
trap 'rm -f "$file.parcial"' EXIT
docker compose exec -T db pg_dump -U aponti -d aponti --format=custom >"$file.parcial"
# Um arquivo cortado ou corrompido não passa daqui.
docker compose exec -T db pg_restore --file=/dev/null <"$file.parcial"
mv "$file.parcial" "$file"

# Só depois de um backup bom.
find "$dir" -maxdepth 1 -type f -name 'aponti-*-chave-*.dump' -mtime "+$days" -delete
echo "Backup salvo: $file"
