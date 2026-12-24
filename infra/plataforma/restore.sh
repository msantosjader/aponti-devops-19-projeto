#!/usr/bin/env bash
# Volta o banco da plataforma para um backup. O banco atual é guardado com outro nome.
#   ./restore.sh <arquivo.dump>
set -euo pipefail
file=$(readlink -f "${1:?Uso: ./restore.sh <arquivo.dump>}")
cd "$(dirname "$(readlink -f "$0")")"
# shellcheck source=comum.sh
. ./comum.sh

[ -r "$file" ] || fail "Não foi possível ler $file."
case "$(basename "$file")" in
  *-chave-"$(key_id)".dump) ;;
  *-chave-*.dump) fail "Este backup foi feito com outra ENCRYPTION_KEY. Coloque a dele no .env." ;;
  *) fail "O nome do arquivo não é o de um backup da plataforma." ;;
esac

read -r -p "O painel ficará fora do ar e voltará a $(basename "$file"). Digite RESTAURAR: " answer
[ "$answer" = RESTAURAR ] || fail "Cancelado. Nada mudou."

sql() { docker compose exec -T db psql -U aponti -d postgres -qv ON_ERROR_STOP=1 -c "$1"; }

docker compose up -d --wait db
# Carrega em um banco à parte: se o arquivo tiver problema, o atual segue intacto.
sql "DROP DATABASE IF EXISTS aponti_restaurado"
sql "CREATE DATABASE aponti_restaurado"
docker compose exec -T db pg_restore -U aponti -d aponti_restaurado --exit-on-error --no-owner <"$file"

previous="aponti_antes_$(date -u +%Y%m%d%H%M%S)"
docker compose stop web api
# As duas trocas em um só comando: ou valem as duas, ou nenhuma.
sql "ALTER DATABASE aponti RENAME TO $previous; ALTER DATABASE aponti_restaurado RENAME TO aponti"
docker compose up -d --wait
echo "Banco restaurado. O anterior ficou guardado como $previous."
