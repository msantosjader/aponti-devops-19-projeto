# Backlog técnico — MVP Plataforma de Deploy (2 Semanas)

Itens priorizados para a equipe assumir com base em [REQUISITOS.md](../REQUISITOS.md).
Ao assumir um item, abra uma branch a partir de `develop` (ex.: `feat/auth-magic-link`) e marque/remova o item no mesmo PR.

---

## 1. Fundação & Limpeza do Backend (Prioridade Alta — Desbloqueia o time)

- [ ] **Remover legado do escopo antigo (Bedrock / `/provision`).**
      Remover `boto3` de `backend/pyproject.toml` (e atualizar `uv.lock`), remover `backend/app/api/v1/endpoints/provision.py`, limpar `ProvisionRequest`/`ProvisionResponse` de `schemas.py` e atualizar `backend/tests/integration/test_api.py`.
- [ ] **Configurar banco de dados e modelos base (`SQLAlchemy 2.0 + Alembic`).**
      Configurar SQLite para dev local e PostgreSQL para produção em `backend/app/infrastructure/db/`, modelando: `User`, `GitHubIntegration`, `VpsServer`, `Application`, `AppEnvironment`, `EnvVar`, `Deployment` e `AuditLog` (espelhando `frontend/src/types/domain.ts`).
- [ ] **Implementar serviço de criptografia em repouso (`RNF01`).**
      Usar `cryptography` (Fernet) com `ENCRYPTION_KEY` via `pydantic-settings` para cifrar chaves privadas SSH, PAT do GitHub e variáveis de ambiente secretas antes de persistir.

---

## 2. Backend — Autenticação, Usuários & GitHub (`RF01`, `RF02`)

- [ ] **Implementar login via Magic Link (`RF01`).**
      Endpoints `POST /api/v1/auth/magic-link` (gera token único temporário e envia por SMTP ou loga no terminal em dev) e `POST /api/v1/auth/verify` (valida token e emite JWT com `email` e `role`).
- [ ] **Implementar gestão de usuários e níveis de acesso (`RF01`).**
      Endpoints `GET/POST/PATCH /api/v1/users` restritos a `admin`, permitindo criar usuários, alterar `role` (`admin`, `developer`, `viewer`) e ativar/revogar acesso. Aplicar dependências de autorização nas rotas da API.
- [ ] **Implementar integração GitHub & GHCR do Admin (`RF02`).**
      Endpoints `GET/PUT /api/v1/integrations/github` (salva organização e PAT cifrado) e `GET /api/v1/github/repos` (consulta GitHub REST API para listar repositórios e branches).

---

## 3. Backend — Múltiplas VPS, Apps & Motor de Deploy (`RF03`–`RF08`)

- [ ] **Implementar CRUD de múltiplas VPS e telemetria via SSH (`RF03`).**
      Endpoints `GET/POST /api/v1/servers` e `POST /api/v1/servers/{id}/test` usando `asyncssh` ou `paramiko` para validar Docker/Compose e coletar métricas estilo Netdata (`CPU %`, `RAM`, `df -BG`, `uptime`, `apt-check`, `/var/run/reboot-required`).
- [ ] **Implementar CRUD de Aplicações, Ambientes e Env Vars (`RF04`, `RF05`).**
      Endpoints `GET/POST /api/v1/apps`, `GET /api/v1/apps/{id}` e `GET/POST/DELETE /api/v1/apps/{id}/envs/{env}/vars` (retornando segredos mascarados na leitura).
- [ ] **Implementar Motor de Deploy assíncrono e Health Check (`RF06`, `RNF02`).**
      Endpoint `POST /api/v1/apps/{id}/deploy` aceitando `environment` e `server_id` escolhido; executar em `BackgroundTasks` (SSH → `docker login ghcr.io` → `docker pull` → gerar `.env` → `docker compose up -d` → validar health check HTTP → gravar logs).
- [ ] **Implementar Rollback em 1 clique, Logs e Auditoria (`RF07`, `RF08`).**
      Endpoints `POST /api/v1/deployments/{id}/rollback`, `GET /api/v1/deployments`, `GET /api/v1/deployments/{id}/logs` e `GET /api/v1/audit-logs`.

---

## 4. Infraestrutura, IaC & Pipelines (`RNF03`, `RNF04`)

- [ ] **Criar templates Terraform para bootstrap de VPS Ubuntu 24.04.**
      Automatizar instalação de Docker, Docker Compose, Nginx (reverse proxy), firewall (UFW) e usuário `deploy` com permissões controladas.
- [ ] **Criar pipeline GHCR e aplicação de referência.**
      Workflow de GitHub Actions de exemplo fazendo build e push taggeado no GHCR + app simples com endpoint `/health` para validar deploy, atualização e rollback ponta a ponta.

---

## 5. Frontend — Integração com API Real (`RF01`–`RF08`)

- [ ] **Conectar `frontend/src/services/platformService.ts` ao FastAPI.**
      Substituir os mocks em memória por chamadas HTTP reais (`fetch`), armazenar JWT da sessão Magic Link, tratar erros da API e aplicar controle visual por `role` (`admin`/`developer`/`viewer`).
- [ ] **Adicionar polling de status e logs durante deploy ativo.**
      Atualizar automaticamente a tela `AppDetailPage` enquanto um deploy estiver com status `running`.

---

## 6. DevSecOps & Qualidade (`RNF05`)

- [ ] **Criar suíte de testes de integração dos novos endpoints no backend.**
      Cobrir auth Magic Link, RBAC, cadastro de VPS (com mock de SSH), apps, env vars cifradas, deploy e rollback em `backend/tests/` mantendo `backend-ci.yml`, `frontend-ci.yml`, `sast.yml` e `secret-scan.yml` verdes.

---

## Concluído

- [x] **Migrar o gitleaks do pre-commit para o subcomando atual.**
      `.husky/pre-commit` atualizado para `gitleaks git --pre-commit --staged --redact --verbose`.
- [x] **Redefinir escopo do MVP, padronizar pastas (`frontend/` e `backend/`) e criar wireframes em TypeScript.**
      Documentado em `REQUISITOS.md` e implementado em `frontend/src/`.
