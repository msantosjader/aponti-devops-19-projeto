# 📋 Especificação de Requisitos e Arquitetura — MVP (2 Semanas)

**Objetivo:** Plataforma de Deploy Automatizado e Gerenciamento de Aplicações (estilo PaaS interno) para a **Terabits Soluções em Tecnologia**, com foco em baixo custo operacional, ferramentas open source e suporte a múltiplas VPS Linux (Ubuntu 24.04 LTS), utilizando login sem senha via **Magic Link**, integração **GitHub/GHCR** via chave configurada pelo Admin, **Docker / Docker Compose**, **Nginx** e **Terraform**.

---

## 1. Requisitos Funcionais (RF)

| ID   | Nome | Descrição Detalhada | Prioridade |
| :--- | :--- | :--- | :--- |
| **RF01** | **Auth Magic Link & RBAC** | Login sem senha por e-mail corporativo cadastrado e ativo. O backend gera token único temporário (expiração 15 min) e envia por SMTP (em `ENV=dev`, loga o link no stdout). Ao validar o token, emite **JWT** contendo `sub` (email) e `role` (`admin` \| `developer` \| `viewer`). Somente `admin` cria/edita/revoga usuários (nome, telefone, e-mail, cargo e perfil) e mantém o cadastro de cargos. O primeiro admin vem de `ADMIN_EMAIL`. | Alta |
| **RF02** | **Integração GitHub & GHCR (Admin)** | Painel exclusivo do `admin` para cadastrar organização GitHub e *Personal Access Token* (PAT **clássico** com escopos `repo` e `read:packages`; o GHCR não aceita tokens fine-grained). O token é cifrado antes de persistir e usado pela plataforma para listar repositórios/branches via GitHub REST API e autenticar `docker login ghcr.io` nas VPS. | Alta |
| **RF03** | **Múltiplas VPS & Telemetria** | Cadastro de N servidores Linux (`name`, `host`, `ssh_port`, `ssh_user`, `provider`, `ssh_private_key` cifrada). Endpoint de teste conecta via SSH sem agente externo e coleta: versão do Docker/Compose, CPU %, RAM (usado/total), Disco livre/usado (`df -BG /`), `uptime` + último boot, atualizações pendentes (`apt-check`) e flag de reinicialização (`/var/run/reboot-required`). | Alta |
| **RF04** | **Aplicações & Ambientes** | Cadastro de aplicações vinculando repositório/branch obtidos da GitHub API, imagem GHCR (`ghcr.io/<org>/<repo>`), stack e ambientes (`dev`, `staging`, `prod`). Cada ambiente aponta para uma `server_id` (VPS padrão), `domain`, `port` e `health_path` (ex.: `/health`). | Alta |
| **RF05** | **Variáveis de Ambiente** | CRUD de variáveis por `(app_id, environment)`. Variáveis marcadas com `is_secret=true` são cifradas em repouso e **nunca** retornam o valor em texto aberto nas listagens (`GET` retorna mascarado `••••`). Na execução do deploy, o backend decifra e escreve o `.env` diretamente no diretório da app na VPS. | Alta |
| **RF06** | **Deploy Automatizado & Escolha de VPS** | Disparo de deploy para `(app_id, environment)` permitindo ao operador selecionar/confirmar a `server_id` de destino com visualização dos recursos disponíveis da VPS. Executa em background: SSH → `docker login ghcr.io` → `docker pull <image>:<sha>` → grava `.env` → `docker compose up -d` → valida HTTP `health_path` (espera `200 OK`) → registra duração, logs e versão atual. | Alta |
| **RF07** | **Histórico & Rollback em 1 Clique** | Toda execução de deploy fica registrada (`Deployment`) com `version_tag`, `commit_sha`, `status` (`running` \| `success` \| `failed` \| `rolled_back`), `health_status` e `triggered_by`. O operador pode acionar **Rollback** a partir de qualquer versão `success` anterior (tanto na tela da App quanto no menu dedicado `Deploys & Rollback`), reapontando o container para a tag/SHA anterior e revalidando o health check. | Alta |
| **RF08** | **Logs & Trilha de Auditoria** | Visualização dos logs do deploy e saída recente do container (`docker logs --tail 200`) no painel. Toda ação crítica (`login`, `user_create`, `env_update`, `server_create`, `server_test`, `deploy`, `rollback`) grava um `AuditLog` imutável com `timestamp`, `actor` (e-mail), `action`, `target` e `details`. | Média |

---

## 2. Matriz de Permissões (RBAC)

| Recurso / Ação | `admin` (Gestor) | `developer` | `viewer` |
| :--- | :---: | :---: | :---: |
| Gerenciar usuários, cargos e níveis de acesso | ✅ | ❌ | ❌ |
| Configurar chave GitHub / GHCR | ✅ | ❌ | ❌ |
| Cadastrar / testar VPS | ✅ | Visualiza + Testa | Visualiza |
| Criar apps e editar env vars (`dev`/`staging`) | ✅ | ✅ | ❌ |
| Editar env vars em `prod` | ✅ | ❌ | ❌ |
| Disparar deploy / rollback em `dev`/`staging` | ✅ | ✅ | ❌ |
| Disparar deploy / rollback em `prod` | ✅ | ❌ | ❌ |
| Consultar logs e trilha de auditoria | ✅ | ✅ | ✅ |

---

## 3. Requisitos Não Funcionais (RNF)

| ID    | Categoria | Especificação Técnica |
| :--- | :--- | :--- |
| **RNF01** | **Segurança & Segredos** | Chaves SSH, PAT do GitHub e env vars secretas cifradas com `cryptography.fernet.Fernet` usando `ENCRYPTION_KEY` do ambiente. Nenhuma credencial retorna em texto aberto na API após salva. Gitleaks obrigatório no pre-commit e CI. |
| **RNF02** | **Execução Assíncrona** | Deploys e testes SSH longos executam em `BackgroundTasks` (ou `asyncio`) no FastAPI. O frontend acompanha via polling de status/logs sem travar a requisição HTTP. |
| **RNF03** | **IaC & Portabilidade** | Templates **Terraform** para bootstrap de VPS Ubuntu 24.04 LTS (Docker, Docker Compose, Nginx reverse proxy, UFW, usuário `deploy`), permitindo replicar em VPS própria ou nuvem (AWS/Azure/GCP). |
| **RNF04** | **Baixo Custo / Open Source** | Zero dependência de serviços pagos de nuvem ou LLMs externos. Stack: FastAPI, SQLAlchemy 2.0 (SQLite dev / PostgreSQL prod), React + TypeScript, Docker, GHCR, Nginx. |
| **RNF05** | **Qualidade & CI Verde** | Backend: `ruff check .`, `ruff format --check .`, `pytest tests/ -v`, `bandit -c pyproject.toml -r app`, `pip-audit`. Frontend: `npm run typecheck`, `npm run lint`, `npm run build`. |

---

## 4. Contratos de Referência (Frontend ↔ Backend)

Os tipos TypeScript em [frontend/src/types/domain.ts](frontend/src/types/domain.ts) e os métodos em [frontend/src/services/platformService.ts](frontend/src/services/platformService.ts) definem o contrato exato que a API `/api/v1` deve atender:

- **Entidades:** `AuthUser`, `ManagedUser`, `GitHubIntegration`, `VpsServer`, `Application`, `AppEnvironment`, `EnvVarItem`, `Deployment`, `AuditLog`, `GitHubRepoOption`.
- **Arquitetura do Backend:** Seguir [docs/adr/0001-estrutura-de-pastas-do-backend.md](docs/adr/0001-estrutura-de-pastas-do-backend.md):
  - `backend/app/api/v1/endpoints/` (rotas HTTP FastAPI)
  - `backend/app/api/v1/schemas.py` (DTOs Pydantic de entrada/saída)
  - `backend/app/domain/` (entidades e regras puras, incluindo RBAC)
  - `backend/app/services/` (casos de uso)
  - `backend/app/infrastructure/` (banco SQLAlchemy, criptografia Fernet, cliente SSH/Docker, cliente GitHub REST, SMTP)

---

## 5. Fora do Escopo do MVP (Fase 2 / Roadmap)

- Orquestração multi-nó com Kubernetes / K3s;
- Dashboards Prometheus + Grafana embutidos no painel;
- Multi-tenancy para clientes externos da Terabits;
- Provisionamento automático multi-cloud (AWS/Azure/GCP);
- Assistente de IA opcional para diagnóstico de logs de falha.
