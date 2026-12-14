# Aponti DevOps — Back-end

API responsável por receber os comandos em linguagem natural, processar via Amazon Bedrock e orquestrar o provisionamento de VPS ou AWS via Terraform.

## 🧱 Stack e Versões

- **Python:** 3.13+ (definido em `.python-version` e travado via `uv`)
- **Framework:** FastAPI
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
cd back-end

# 3. Sincronizar dependências (cria o .venv e instala tudo exatamente como no uv.lock)
uv sync --locked

# 4. Configurar variáveis de ambiente
cp .env.example .env

# 5. Rodar o servidor
uv run uvicorn app.main:app --reload
```

API disponível em `http://127.0.0.1:8000` e documentação interativa em `http://127.0.0.1:8000/docs`.

## 🧪 Verificações de Qualidade e Testes

```bash
uv run ruff check .
uv run ruff format --check .
uv run pytest tests/ -v
uv run bandit -c pyproject.toml -r app
```
