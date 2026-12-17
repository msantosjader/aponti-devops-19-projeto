# 📋 Ficha de Requisitos e Divisão de Tarefas — MVP (2 Semanas)

**Objetivo:** Plataforma de Deploy Automatizado e Gerenciamento de Aplicações (estilo PaaS interno) com foco em baixo custo operacional, tecnologias open source e suporte a múltiplas VPS Linux (Ubuntu 24.04 LTS), utilizando login via Magic Link, chave GitHub/GHCR configurada pelo Admin, Docker e Terraform.

---

## 1. Requisitos Funcionais (RF)

| ID   | Descrição                                                                                                   | Prioridade |
| :--- | :---------------------------------------------------------------------------------------------------------- | :--------- |
| RF01 | **Autenticação via Magic Link e Controle de Acesso:** Login sem senha por e-mail; criação de usuários e definição de nível de acesso (`admin`, `developer`, `viewer`) pelo Gestor/Admin. | Alta       |
| RF02 | **Integração GitHub & GHCR (Admin):** Cadastro pelo Admin de chave/token GitHub (PAT/Fine-grained) para listar repositórios e autenticar pulls no GHCR. | Alta |
| RF03 | **Cadastro de Múltiplas VPS:** Registrar servidores Linux (host, porta, usuário, chave SSH) com teste de conexão e verificação de Docker/Compose. | Alta |
| RF04 | **Cadastro de Aplicações e Ambientes:** Vincular repositórios/branches (via API GitHub) a ambientes (`dev`, `staging`, `prod`) e à VPS de destino. | Alta |
| RF05 | **Gestão de Variáveis de Ambiente:** CRUD de env vars por app/ambiente, mascaradas na interface e injetadas no container no momento do deploy. | Alta |
| RF06 | **Deploy Automatizado:** Pull de imagem do GHCR (ou build Docker) na VPS via SSH, subida de container versionado (`commit SHA` / tag) atrás de Nginx e validação de *health check*. | Alta |
| RF07 | **Histórico e Rollback em 1 Clique:** Registrar todos os deploys (versão, status, autor, data/hora) e permitir reverter para uma versão estável anterior. | Alta |
| RF08 | **Logs e Auditoria:** Visualizar logs do deploy e logs recentes do container (`docker logs`) na UI, mantendo trilha de auditoria das ações. | Média |

---

## 2. Requisitos Não Funcionais (RNF)

| ID    | Descrição                                                                                   | Meta DevSecOps                                             |
| :---- | :------------------------------------------------------------------------------------------ | :--------------------------------------------------------- |
| RNF01 | **Segurança e Segredos:** Chaves SSH, tokens GHCR/OAuth e env vars nunca expostos no front ou Git. | Cifragem no backend, mascaramento na UI e Gitleaks no CI.  |
| RNF02 | **Desempenho:** O deploy não deve travar a interface web.                                   | Execução assíncrona em background no FastAPI + polling.    |
| RNF03 | **IaC e Portabilidade:** Preparação base de VPS (Docker, Compose, Nginx, firewall) reprodutível. | Templates Terraform para Ubuntu 24.04 (portável p/ nuvem). |
| RNF04 | **Baixo Custo / Open Source:** Sem dependência de serviços pagos de nuvem ou LLMs externos. | Stack 100% open source rodando em infraestrutura própria.  |
| RNF05 | **Qualidade:** Código limpo com análise estática, SCA e testes automatizados.               | CI verde obrigatório (`ruff`, `pytest`, `bandit`, `eslint`). |

---

## 3. Divisão de Frentes de Trabalho (MVP — 2 Semanas)

Para atacar o problema em 4 frentes paralelas com entregas incrementais:

### ⚙️ Dev 1: TODO: nome (Backend & Motor de Deploy)

**Foco:** API REST, integração GitHub e execução de deploy/rollback nas VPS.

- **Tarefas:**
  - Implementar modelos e persistência (`users`, `servers`, `apps`, `env_vars`, `deployments`, `audit_logs`) em SQLite/PostgreSQL respeitando a Clean Architecture (`backend/app/`).
  - Implementar autenticação via **Magic Link** (envio por e-mail + JWT da plataforma) e gestão pelo Admin da chave/token **GitHub REST API / GHCR** (listar repositórios, branches e commits/tags).
  - Criar o executor SSH/Docker assíncrono (`asyncssh` ou `paramiko`) para testar conexão na VPS, injetar `.env`, puxar/buildar imagem taggeada, subir container, checar *health check* e capturar logs.
  - Implementar endpoint de **rollback** reutilizando a tag/imagem anterior registrada no histórico.
  - **Entrega:** Endpoints `/api/v1/auth`, `/servers`, `/apps`, `/envs`, `/deploys`, `/rollback` e `/logs` funcionais ponta a ponta.

### 🏗️ Dev 2: TODO: nome (Infraestrutura, IaC & Pipelines)

**Foco:** Padronização de VPS, Terraform, Docker/GHCR e app de referência.

- **Tarefas:**
  - Criar templates **Terraform** para bootstrap de VPS Ubuntu 24.04 LTS (instalação de Docker, Docker Compose, Nginx como reverse proxy e usuário de deploy com permissões controladas).
  - Criar workflow padrão de **GitHub Actions** para build e push de imagens Docker taggeadas para o **GHCR**.
  - Disponibilizar uma **aplicação de referência** simples com endpoint `/health` para validar deploy, atualização e rollback em VPS de teste.
  - **Entrega:** VPS preparada via Terraform e fluxo Git → GHCR → VPS validado.

### 🎨 Dev 3: TODO: nome (Frontend & UI/UX)

**Foco:** Painel técnico para operação sem acesso direto à VPS.

- **Tarefas:**
  - Migrar o projeto `frontend/` de JavaScript para TypeScript (`tsconfig`, `.tsx`).
  - Construir fluxo de **Login via Magic Link**, tela Admin de **Integração GitHub (PAT/GHCR)**, cadastro/status de **Múltiplas VPS** (com botão de teste de conexão) e cadastro de **Apps/Ambientes** (selecionando repo/branch da API).
  - Construir tela de **Variáveis de Ambiente** (valores mascarados) e painel de **Deploys** com botões de **Deploy**, **Rollback em 1 clique** e visualizador de **Logs**.
  - **Entrega:** Interface conectada aos endpoints reais do FastAPI com feedback de carregamento e status em tempo real.

### 🛡️ Dev 4: TODO: nome (DevSecOps, Segurança & Qualidade)

**Foco:** Proteção de credenciais, pipelines e testes automatizados.

- **Tarefas:**
  - Implementar cifragem em repouso para chaves SSH, tokens e variáveis de ambiente no backend.
  - Manter e refinar as esteiras de CI/DevSecOps (`.github/workflows/`): `ruff`, `pytest`, `bandit`, `pip-audit`, `gitleaks`, SAST/DAST e build Docker (`frontend` e `backend`).
  - Criar testes de integração dos fluxos críticos (cadastro de VPS, criação de app, deploy e rollback com mock de SSH).
  - **Entrega:** Pipeline 100% verde, segredos protegidos e cobertura de testes dos fluxos críticos.

---

## 4. Fora do Escopo do MVP (Fase 2 / Roadmap)

Para garantir entrega funcional em 2 semanas, os itens abaixo ficam planejados para etapas futuras:

- Orquestração multi-nó com Kubernetes / K3s;
- Dashboards Prometheus + Grafana embutidos no painel;
- RBAC granular multi-tenant para clientes externos;
- Provisionamento automático multi-cloud (AWS, Azure, Google Cloud);
- Assistente de IA opcional para diagnóstico de logs de falha.
