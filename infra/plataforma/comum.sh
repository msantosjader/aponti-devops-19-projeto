# Funções usadas por backup.sh e restore.sh.
# shellcheck shell=bash

fail() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

[ -f .env ] || fail "Falta o arquivo .env. Veja o README.md."

# Lê um valor do .env sem executar o arquivo.
setting() {
  local value
  value=$(sed -n "s/^$1=//p" .env | tail -n1 | sed "s/^'\(.*\)'\$/\1/; s/^\"\(.*\)\"\$/\1/")
  printf '%s' "${value:-${2:-}}"
}

# Identifica a ENCRYPTION_KEY sem revelá-la.
key_id() {
  local key
  key=$(setting ENCRYPTION_KEY)
  [ -n "$key" ] || fail "Falta a ENCRYPTION_KEY no .env."
  printf '%s' "$key" | sha256sum | cut -c1-12
}
