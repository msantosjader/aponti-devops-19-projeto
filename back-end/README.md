API responsável por receber os comandos em linguagem natural, processar via Amazon Bedrock e orquestrar o provisionamento de VPS ou AWS via Terraform.

## 🧱 Stack e Versões
- **Python:** 3.12+ (travado via `uv`)
- **Framework:** FastAPI
- **Gerenciador:** `uv` (substitui pip/poetry, ultra-rápido)
- **Qualidade:** Ruff (Lint e Format)
- **Testes:** Pytest
- **Container:** Docker (Python slim, non-root)

## 🚀 Setup Local Rápido

Se você acabou de clonar o projeto, siga estes passos:

```bash
# 1. Instalar o uv (se não tiver)
curl -LsSf https://astral.sh/uv/install.sh | sh
source $HOME/.local/bin/env

# 2. Entrar na pasta
cd back-end

# 3. Sincronizar dependências (cria o .venv e instala tudo exatamente como no uv.lock)
uv sync

# 4. Configurar variáveis de ambiente
cp .env.example .env

# 5. Rodar o servidor
uv run uvicorn app.main:app --reload
