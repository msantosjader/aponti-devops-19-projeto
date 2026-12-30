# Aponti DevOps — Backend

API da plataforma de deploy: autenticação, integração com GitHub/GHCR, cadastro de VPS e aplicações, deploy e rollback via SSH.

## 🧱 Stack e Versões

- **Python:** 3.13+ (definido em `.python-version` e travado via `uv`)
- **Framework:** FastAPI
- **Banco:** SQLAlchemy 2.0 + Alembic (SQLite em dev, PostgreSQL em produção)
- **Gerenciador:** `uv`
- **Qualidade:** Ruff (lint e formatação), Bandit (SAST) e pip-audit (SCA)
- **Testes:** Pytest
- **Container:** Docker (Python slim, non-root)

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

# 7. Subir o Mailpit, que recebe os e-mails de teste
docker compose -f ../docker-compose.dev.yml up -d

# 8. Rodar o servidor
uv run uvicorn app.main:app --reload
```

API disponível em `http://127.0.0.1:8000` e documentação interativa em `http://127.0.0.1:8000/docs`.

## 🔑 Login em desenvolvimento

Só entra quem está cadastrado e ativo. Ao iniciar, a API cria o admin definido em `ADMIN_EMAIL` se ainda não houver nenhum; ele cadastra os demais em `POST /api/v1/users`.

1. Peça o link em `POST /api/v1/auth/magic-link` com o e-mail cadastrado.
2. Abra o e-mail no Mailpit, em `http://localhost:8025` (o link também aparece no log da API).
3. Envie o `token` do link para `POST /api/v1/auth/verify`.
4. Use o `access_token` recebido no cabeçalho `Authorization: Bearer`.

Cada usuário recebe no máximo 3 links a cada 15 minutos. Acima disso, a API responde igual, mas não envia (aparece `magic_link_rate_limited` no log).

## 🐙 Integração com GitHub e GHCR

O admin cadastra a organização (ou conta pessoal) e o token em `PUT /api/v1/integrations/github`. Use um token **clássico** com os escopos `repo` e `read:packages`: o GHCR não aceita os fine-grained. Prefira a conta de um usuário só para isso, porque o escopo `repo` dá acesso a todos os repositórios dela.

## 🖥️ Servidores (VPS)

Cadastre em `POST /api/v1/servers` um usuário com acesso ao Docker e uma chave SSH **sem senha**, de preferência criada só para a plataforma. `POST /api/v1/servers/{id}/test` conecta e coleta a telemetria; se falhar, o motivo vem em `lastError`.

Na primeira conexão, a API grava a identidade do servidor (`hostKeyFingerprint`). Se ela mudar, a conexão é recusada. Confira a impressão digital com `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` na VPS.

## 🚀 Deploy

`POST /api/v1/apps/{id}/deploy` com `{"environment": "staging"}` publica o último commit da branch do ambiente. A resposta vem na hora; acompanhe em `GET /api/v1/deployments/{id}/logs`.

- **Imagem:** o pipeline do repositório precisa publicar `ghcr.io/<org>/<repo>:<sha completo do commit>`.
- **CI:** o deploy lê no GitHub o resultado do CI do commit (GitHub Actions e status de outros serviços). Em `dev` e `staging`, só avisa. Em `prod`, responde `409` se o CI falhou, está em andamento, não existe ou não pôde ser consultado. Um admin pode liberar com `ciOverrideReason`, que fica na auditoria. Consulte antes em `GET /api/v1/apps/{id}/envs/{ambiente}/ci`. Rollbacks não dependem do CI.
- **VPS:** precisa de Docker com o plugin Compose, `curl` e um usuário SSH com acesso ao Docker.
- **Health check:** a aplicação tem cerca de 1 minuto para responder `200` no caminho configurado. Senão, a versão anterior é restaurada.
- **Domínio e HTTPS:** com a versão no ar, a API publica o domínio no Nginx da VPS e emite o certificado. Se falhar (ex.: o DNS ainda não aponta para a VPS), o deploy continua válido e o motivo fica em `domainError`; corrija e faça o deploy de novo. A VPS precisa ter sido preparada por `infra/terraform`.
- **Edição do domínio:** vale a partir do próximo deploy. Até lá, `publishedDomain` mostra o que está no ar.
- **Rollback:** `POST /api/v1/deployments/{id}/rollback` volta para a versão daquele deploy, com as variáveis atuais.
- **Processo único:** rode a API com um só worker. Ao iniciar, ela marca como falhos os deploys que estavam em andamento.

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

Os testes usam SQLite. Para rodá-los também em PostgreSQL, como no CI:

```bash
docker run -d --rm --name aponti-pg -e POSTGRES_PASSWORD=teste -p 127.0.0.1:55432:5432 postgres:17-alpine
TEST_POSTGRES_URL=postgresql+asyncpg://postgres:teste@127.0.0.1:55432/postgres uv run pytest tests/integration
docker stop aponti-pg
```

## 🏭 Produção

Dockerfile, Compose, HTTPS e backup: veja [`infra/plataforma`](../infra/plataforma/README.md).
