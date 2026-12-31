# Backlog Técnico — MVP Plataforma de Deploy (2 Semanas)

> **Instruções para agentes/desenvolvedores:**
> 1. Leia [REQUISITOS.md](../REQUISITOS.md), [docs/adr/0001-estrutura-de-pastas-do-backend.md](adr/0001-estrutura-de-pastas-do-backend.md) e [frontend/src/types/domain.ts](../frontend/src/types/domain.ts) antes de iniciar qualquer tarefa.
> 2. Ao assumir um item, crie uma branch a partir de `develop` (ex.: `feat/backend-auth-magic-link`) e marque o checkbox `[x]` no mesmo PR.
> 3. Todo PR deve passar nos checks locais antes do push:
>    - Backend (`cd backend`): `uv run ruff check . && uv run ruff format --check . && uv run pytest tests/ -v && uv run bandit -c pyproject.toml -r app`
>    - Frontend (`cd frontend`): `npm run typecheck && npm run lint && npm test && npm run build`

---

## 1. Fundação & Limpeza do Backend (Prioridade Alta — Executar Primeiro)

### TASK-01: Remover legado do escopo antigo (Bedrock / `/provision`)
- [x] **Assumir TASK-01**
- **Arquivos alvo:**
  - `backend/pyproject.toml` e `backend/uv.lock`
  - `backend/app/api/v1/endpoints/provision.py` (remover)
  - `backend/app/api/v1/schemas.py`
  - `backend/app/main.py`
  - `backend/tests/integration/test_api.py`
- **Especificação:**
  - Remover `boto3` das dependências de `backend/pyproject.toml` e regenerar `backend/uv.lock` (`uv lock`).
  - Adicionar dependências necessárias ao MVP em `backend/pyproject.toml`: `sqlalchemy>=2.0`, `aiosqlite`, `alembic`, `cryptography`, `pyjwt`, `asyncssh`, `httpx`.
  - Remover `provision.py` e o `include_router(provision_router)` de `main.py` (mantendo `/health`).
  - Limpar `ProvisionRequest` e `ProvisionResponse` de `schemas.py` e substituir `test_provision_invalid_provider` em `test_api.py` mantendo `test_health_check`.
- **Critério de aceite:** `uv sync --locked`, `ruff`, `pytest` e `bandit` passam sem `boto3` nem referências a Bedrock/provision.

### TASK-02: Configurar banco de dados, migrations e criptografia (`RNF01`)
- [x] **Assumir TASK-02**
- **Arquivos alvo:**
  - `backend/app/core/config.py` e `backend/.env.example`
  - `backend/app/infrastructure/db/` (`session.py`, `models.py`)
  - `backend/app/infrastructure/security/crypto.py`
  - `backend/alembic/`
- **Especificação:**
  - Em `config.py` (`pydantic-settings`), configurar: `DATABASE_URL` (default `sqlite+aiosqlite:///./aponti.db`), `JWT_SECRET`, `ENCRYPTION_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `APP_ENV` (`dev`/`prod`), `FRONTEND_URL`. Atualizar `.env.example` com placeholders seguros (sem segredos reais para não disparar Gitleaks).
  - Criar `crypto.py` usando `cryptography.fernet.Fernet` com `encrypt_secret(plain: str) -> str` e `decrypt_secret(cipher: str) -> str`.
  - Criar modelos SQLAlchemy 2.0 mapeando: `User`, `MagicLinkToken`, `GitHubIntegration`, `VpsServer`, `Application`, `AppEnvironment`, `EnvVar`, `Deployment`, `AuditLog`.
  - Configurar Alembic com migration inicial.
- **Critério de aceite:** Migration sobe o schema completo em SQLite local e testes unitários validam `encrypt_secret`/`decrypt_secret` (texto cifrado != texto original).

---

## 2. Backend — Autenticação, Usuários & GitHub (`RF01`, `RF02`)

### TASK-03: Autenticação via Magic Link e RBAC (`RF01`)
- [x] **Assumir TASK-03**
- **Arquivos alvo:**
  - `backend/app/api/v1/endpoints/auth.py` e `users.py`
  - `backend/app/api/v1/deps.py` (dependencies FastAPI `get_current_user`, `require_role(...)`)
  - `backend/app/infrastructure/mail/smtp.py`
- **Especificação:**
  - `POST /api/v1/auth/magic-link` recebe `{ "email": "..." }`:
    - Se o e-mail existir na tabela `users` com `active=True`, gera token aleatório (`secrets.token_urlsafe(32)`), salva hash SHA-256 no banco com expiração de 15 minutos e envia link `${FRONTEND_URL}/auth/verify?token=...` via SMTP (quando `APP_ENV=dev`, imprime o link no log estruturado via `structlog`).
    - Retorna sempre `200 OK` genérico para evitar enumeração de e-mails.
  - `POST /api/v1/auth/verify` recebe `{ "token": "..." }`: valida existência, expiração e uso único; marca como usado, atualiza `last_login_at`, grava `AuditLog(action="login")` e retorna `{ "access_token": "<jwt>", "user": { "email", "name", "role" } }`.
  - `GET /api/v1/users`, `POST /api/v1/users`, `PATCH /api/v1/users/{id}` (restritos a `role == "admin"`): criar usuário (`name`, `email`, `role`), alterar `role` (`admin` | `developer` | `viewer`) e alternar `active`.
- **Critério de aceite:** Testes de integração cobrindo fluxo completo de Magic Link, bloqueio de usuário `active=False`, expiração de token e retorno `403 Forbidden` para `developer`/`viewer` nas rotas `/users`.

### TASK-03B: Cadastro de cargos e dados do usuário (`RF01`)
- [x] **Assumir TASK-03B**
- **Arquivos alvo:** `backend/app/api/v1/endpoints/job_titles.py` e `users.py`, `backend/app/services/job_title_service.py`
- **Especificação:**
  - `GET`, `POST /api/v1/job-titles` e `PATCH`, `DELETE /api/v1/job-titles/{id}` (`admin`): cadastro de cargos/funções (`name`, `description`). Um cargo em uso não pode ser excluído.
  - Usuário ganha `phone` (opcional) e `jobTitleId` (opcional). Sem `role` informado, o perfil é `viewer`.
  - O cargo é informativo: as permissões continuam vindo de `role`. Permissões por cargo ficam para uma próxima etapa.
- **Critério de aceite:** Testes de RBAC, nome duplicado, exclusão de cargo em uso e migration sem perda de dados existentes.

### TASK-04: Integração GitHub & GHCR configurada pelo Admin (`RF02`)
- [x] **Assumir TASK-04**
- **Arquivos alvo:**
  - `backend/app/api/v1/endpoints/integrations.py` e `github.py`
  - `backend/app/infrastructure/github/client.py`
- **Especificação:**
  - `GET /api/v1/integrations/github` (`admin`): retorna `{ organization, token_masked, status, scopes, updated_at, updated_by }` (nunca retorna o token decifrado).
  - `PUT /api/v1/integrations/github` (`admin`): recebe `{ organization, token }`, valida o token chamando `GET https://api.github.com/user` (ou `/orgs/{org}`), cifra com `encrypt_secret`, persiste e grava `AuditLog`.
  - `GET /api/v1/github/repos` (`admin` | `developer`): usa o PAT decifrado para listar repositórios e branches da organização via GitHub REST API, retornando formato compatível com `GitHubRepoOption` (`fullName`, `defaultBranch`, `branches`, `suggestedImage`).
- **Critério de aceite:** Testes com mock HTTP (`httpx`) validando mascaramento do token, erro `400/502` quando token GitHub é inválido e listagem de repositórios.

---

## 3. Backend — Múltiplas VPS, Apps & Motor de Deploy (`RF03`–`RF08`)

### TASK-05: Cadastro de Múltiplas VPS e Telemetria estilo Netdata via SSH (`RF03`)
- [x] **Assumir TASK-05**
- **Arquivos alvo:**
  - `backend/app/api/v1/endpoints/servers.py`
  - `backend/app/infrastructure/ssh/client.py`
- **Especificação:**
  - `GET /api/v1/servers` e `POST /api/v1/servers` (`admin`): cadastra `name`, `host`, `ssh_port`, `ssh_user`, `provider`, `ssh_private_key` (cifrada em repouso; nunca retornada no `GET`).
  - `POST /api/v1/servers/{id}/test` (`admin` | `developer`): conecta via `asyncssh` na VPS e executa coleta única (sem agente instalado):
    - OS: `lsb_release -ds || cat /etc/os-release`
    - Docker / Compose: `docker --version` e `docker compose version`
    - CPU %: leitura de `/proc/stat` ou `top -bn1`
    - RAM (GB): `free -m`
    - Armazenamento (GB): `df -BG --output=used,size / | tail -n1`
    - Uptime & Boot: `uptime -p` e `uptime -s`
    - Atualizações (Ubuntu): `/usr/lib/update-notifier/apt-check 2>&1` (formato `total;security`)
    - Reboot pendente: `test -f /var/run/reboot-required && echo 1 || echo 0`
  - Identidade do servidor: a chave de host é gravada na primeira conexão e exigida nas seguintes. `DELETE /api/v1/servers/{id}/host-key` (`admin`) aceita uma nova, para VPS reinstalada.
  - Atualiza `status` (`online` ou `offline`), `last_error`, `last_checked_at` e grava `AuditLog(action="server_test")`.
- **Critério de aceite:** Testes unitários de parsing das saídas Linux e teste de integração com mock de `asyncssh` cobrindo VPS online e VPS inacessível (timeout/erro SSH → `status="offline"`).

### TASK-06: CRUD de Aplicações, Ambientes e Variáveis de Ambiente (`RF04`, `RF05`)
- [x] **Assumir TASK-06**
- **Arquivos alvo:**
  - `backend/app/api/v1/endpoints/apps.py`
  - `backend/app/api/v1/endpoints/envs.py`
- **Especificação:**
  - `GET /api/v1/apps`, `POST /api/v1/apps`, `GET /api/v1/apps/{id}`: retorna estrutura compatível com `Application` e `AppEnvironment`.
  - `GET /api/v1/apps/{id}/envs/{env}/vars`: lista variáveis; quando `is_secret=True`, retorna `value="••••••••"` (nunca expõe o segredo).
  - `POST /api/v1/apps/{id}/envs/{env}/vars` e `DELETE /api/v1/apps/{id}/envs/{env}/vars/{var_id}`: exige `admin` para `env == "prod"` e `admin`/`developer` para `dev`/`staging`. Grava `AuditLog(action="env_update")`.
- **Critério de aceite:** Testes validando RBAC em `prod` vs `staging` e mascaramento de `is_secret=True` no `GET`.

### TASK-07: Motor de Deploy Assíncrono, Health Check, Rollback, Logs & Auditoria (`RF06`–`RF08`)
- [x] **Assumir TASK-07**
- **Arquivos alvo:**
  - `backend/app/api/v1/endpoints/deployments.py` e `audit.py`
  - `backend/app/services/deploy_service.py`
  - `backend/app/infrastructure/ssh/deployer.py`
- **Especificação:**
  - `POST /api/v1/apps/{id}/deploy` recebe `{ "environment": "prod|staging|dev", "server_id": "<opcional>" }`:
    - Respeita RBAC (`prod` exige `admin`).
    - Cria registro `Deployment(status="running")` e retorna `202 Accepted` imediatamente (`RNF02`), disparando `BackgroundTasks`:
      1. Resolve `server_id` (usa o enviado ou o padrão do ambiente; atualiza o ambiente se mudou).
      2. Consulta último commit SHA da branch na GitHub API (ou usa tag informada).
      3. Conecta via SSH na VPS: `docker login ghcr.io` (com PAT decifrado), `docker pull ghcr.io/<repo>:<sha>`, escreve `.env.<env>` com variáveis decifradas, gera/atualiza `docker-compose.yml` da app e roda `docker compose -p <app>-<env> up -d --remove-orphans`.
      4. Valida HTTP `health_path` na porta do container; se falhar após retries, marca `status="failed"`, `health_status="unhealthy"`. Se `200 OK`, marca `status="success"`, `health_status="healthy"` e atualiza `current_version` do ambiente.
      5. Salva todas as linhas de log e grava `AuditLog(action="deploy")`.
  - `POST /api/v1/deployments/{id}/rollback`: reutiliza `commit_sha`/`version_tag` de um deploy anterior `success`, sobe o container novamente na VPS, revalida health check, cria novo registro `Deployment(status="rolled_back")` e grava `AuditLog(action="rollback")`.
  - `GET /api/v1/deployments`, `GET /api/v1/deployments/{id}/logs` (retorna logs do deploy + `docker logs --tail 100` se solicitado) e `GET /api/v1/audit-logs`.
- **Critério de aceite:** Testes de integração com mock de SSH/GitHub/HTTP cobrindo deploy `success`, deploy `failed` (health check != 200) e `rollback` para versão anterior.
- **Decisões da implementação:**
  - A plataforma reserva uma porta por ambiente em cada VPS (`20000` a `29999`), aberta só em `127.0.0.1`.
  - Um deploy por vez em cada ambiente, garantido por índice único no banco.
  - Se o health check falhar, a versão anterior é restaurada.
  - As variáveis vão no próprio arquivo do Compose, com permissão `600`, em vez de `.env.<env>`, que não preserva todos os caracteres.

### TASK-12: Editar e excluir aplicações, ambientes e VPS (`RF03`, `RF04`)
- [x] **Assumir TASK-12**
- **Especificação:** `PATCH` e `DELETE` em `/servers/{id}`, `/apps/{id}` e `/apps/{id}/envs/{env}`.
  - Edições de ambiente valem no próximo deploy. Nome e repositório da aplicação não mudam.
  - Excluir remove também o container em todas as VPS usadas. Se uma não responder, nada é excluído, salvo com `?force=true`.
  - VPS em uso por algum ambiente não pode ser excluída.

### TASK-13: Conferir os testes da aplicação antes e depois do deploy
- [ ] **Assumir TASK-13** (a parte "Antes" está pronta; falta a "Depois")
- **Antes:** ler no GitHub o resultado do CI do commit e mostrá-lo no painel. Em `prod`, bloquear se não passou; em `dev` e `staging`, só avisar.
- **Depois:** verificações cadastradas pelo usuário (ex.: `/login` responde `200`). Se alguma falhar, restaurar a versão anterior.
- Os testes rodam no GitHub Actions, nunca na plataforma.

### TASK-14: Colocar a plataforma em produção
- [x] **Assumir TASK-14**
- **Entrega:** `infra/plataforma/`. Falta validar em uma VPS real.
- **Especificação:** `Dockerfile` do backend, driver do PostgreSQL (`asyncpg`), Compose de produção e backup do banco e da `ENCRYPTION_KEY`, guardados em lugares diferentes. A API deve rodar com um só worker.

### TASK-15: Monitoramento com alerta por e-mail (depende da TASK-07)
- [ ] **Assumir TASK-15**
- **Especificação:** conferir periodicamente a saúde das aplicações no ar e avisar por e-mail quando uma cair ou voltar, sem repetir o mesmo alerta.

### TASK-07B: Domínio e HTTPS (depende da TASK-07 e da TASK-08)
- [x] **Assumir TASK-07B**
- **Especificação:** publicar o domínio de cada ambiente no Nginx da VPS, apontando para a porta reservada, com certificado HTTPS renovado automaticamente. Sem ela, a aplicação roda e passa no health check, mas não abre pelo domínio.

---

## 4. Infraestrutura, IaC & Pipelines (`RNF03`, `RNF04`)

### TASK-08: Templates Terraform para Bootstrap de VPS Ubuntu 24.04
- [x] **Assumir TASK-08**
- **Arquivos alvo:** `infra/terraform/` (`main.tf`, `variables.tf`, `outputs.tf`, `scripts/bootstrap-ubuntu.sh`)
- **Especificação:**
  - Script/provisioner idempotente para VPS Ubuntu 24.04 LTS instalando: Docker Engine, Docker Compose plugin, Nginx (reverse proxy), UFW (portas 22, 80, 443) e usuário `deploy` pertencente ao grupo `docker`.
- **Critério de aceite:** `terraform fmt -check` e `terraform validate` passando sem erros; documentação de uso em `infra/terraform/README.md`.

### TASK-09: Pipeline GHCR + Aplicação de Referência
- [x] **Assumir TASK-09**
- **Arquivos alvo:** `examples/reference-app/` (ou repositório separado documentado)
- **Especificação:**
  - App mínima (FastAPI ou Node.js) com `Dockerfile`, `GET /health` retornando `{"status": "ok"}` e workflow `.github/workflows/publish-ghcr.yml` publicando imagem com tag `<commit_sha>` e `latest` em `ghcr.io`.
- **Critério de aceite:** Deploy, atualização de versão e rollback em 1 clique validados ponta a ponta contra uma VPS de teste.
- **Pendente:** executar o roteiro de `examples/reference-app/README.md` em uma VPS, depois do merge do backend.

---

## 5. Frontend — Integração com API Real (`RF01`–`RF08`)

### TASK-10: Substituir mocks por cliente HTTP FastAPI em `platformService.ts`
- [x] **Assumir TASK-10**
- **Arquivos alvo:**
  - `frontend/src/services/apiClient.ts` (novo) e `frontend/src/services/platformService.ts`
  - `frontend/src/pages/LoginPage.tsx` (tratar rota `/auth/verify?token=...` via URL)
  - `frontend/src/App.tsx` (persistência de JWT em `localStorage`/session e guardas de UI por `role`)
- **Especificação:**
  - Ler `VITE_API_URL` (default `http://127.0.0.1:8000/api/v1`).
  - Enviar `Authorization: Bearer <jwt>` em todas as requisições autenticadas; tratar `401` (deslogar) e exibir erros HTTP (`403`, `422`, `502`) na interface.
  - Ocultar/desabilitar botões de Admin (`Usuários & Acessos`, `Integrações`, deploy em `prod`) quando `user.role !== 'admin'`.
- **Critério de aceite:** `npm run typecheck && npm run lint && npm run build` passando e fluxo completo funcionando contra o backend local.

### TASK-11: Polling de status e logs durante deploy ativo
- [x] **Assumir TASK-11**
- **Arquivos alvo:** `frontend/src/pages/AppDetailPage.tsx` e `DeploysPage.tsx`
- **Especificação:**
  - Enquanto houver deploy com `status === 'running'`, fazer polling a cada 2–3s em `GET /api/v1/deployments/{id}/logs` atualizando o terminal em tempo real até atingir `success` ou `failed`.
- **Critério de aceite:** Terminal atualiza progressivamente sem recarregar a página e encerra o polling ao finalizar o deploy.

---

## 6. Concluído

- [x] **Migrar o gitleaks do pre-commit para o subcomando atual.**
- [x] **Redefinir escopo do MVP (`REQUISITOS.md`), padronizar pastas (`frontend/` e `backend/`), limpar CI (`frontend-ci.yml`) e criar wireframes em TypeScript (`frontend/src/`).**
