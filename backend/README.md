# Aponti DevOps — Backend

API da plataforma de deploy: autenticação, integração com GitHub/GHCR, cadastro de VPS e aplicações, deploy e rollback via SSH.

## 🧱 Stack e Versões

- **Python:** 3.13+ (definido em `.python-version` e travado via `uv`)
- **Framework:** FastAPI
- **Banco:** SQLAlchemy 2.0 + Alembic (SQLite em dev, PostgreSQL em produção)
- **Gerenciador:** `uv`
- **Qualidade:** Ruff (lint e formatação), Bandit (SAST) e pip-audit (SCA)
- **Testes:** Pytest
- **Container:** Docker (previsto: Python slim, non-root)

## 🚀 Setup Local Rápido

Se você acabou de clonar o projeto, siga estes passos:

```bash
# 1. Instalar o uv (se não tiver)
curl -LsSf https://astral.sh/uv/install.sh | sh
source $HOME/.local/bin/env

# 2. Entrar na pasta
cd backend

# 3. Sincronizar dependências (cria o .venv e instala tudo exatamente como no uv.lock)
uv sync --locked

# 4. Configurar variáveis de ambiente
cp .env.example .env

# 5. Gerar JWT_SECRET e ENCRYPTION_KEY e colar os resultados no .env
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# 6. Criar ou atualizar o banco
uv run alembic upgrade head

# 7. Criar o primeiro admin (os demais usuários são criados pela API)
uv run python -m app.cli create-admin --name "Seu Nome" --email voce@empresa.com

# 8. Rodar o servidor
uv run uvicorn app.main:app --reload
```

API disponível em `http://127.0.0.1:8000` e documentação interativa em `http://127.0.0.1:8000/docs`.

## 🔑 Login em desenvolvimento

`POST /api/v1/auth/magic-link` com o seu e-mail escreve o link no log da API. Envie o `token` dele para `POST /api/v1/auth/verify` e use o `access_token` recebido no cabeçalho `Authorization: Bearer`.

## 🗄️ Migrations

Depois de alterar `app/infrastructure/db/models.py`, gere a migration e revise o arquivo antes do commit:

```bash
uv run alembic upgrade head
uv run alembic revision --autogenerate -m "descreve a mudança"
```

O teste `test_migration_matches_models` falha se um modelo mudar sem migration.

> **Guarde a `ENCRYPTION_KEY` de produção fora do servidor.** Sem ela, chaves SSH, token do GitHub e variáveis secretas do banco não podem ser recuperados.

## 🧪 Verificações de Qualidade e Testes

```bash
uv run ruff check .
uv run ruff format --check .
uv run pytest tests/ -v
uv run bandit -c pyproject.toml -r app
```
