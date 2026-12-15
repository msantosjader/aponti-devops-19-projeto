# Requisitos — Trilho (MVP)

**Objetivo:** Plataforma web para simplificar a esteira de CI/CD em servidores VPS (Ubuntu 24.04 + Docker) já existentes, com receitas por stack (*cookbooks*), publicação de imagens no GHCR, deploy automatizado, logs, variáveis de ambiente e rollback.

Baseado no briefing do Projeto Integrador da Terabits (baixo custo, ferramentas open source e infraestrutura própria). O MVP não usa IA generativa nem exige conta AWS.

## 1. Requisitos funcionais (RF)

| ID | Requisito | Prioridade | Critério de aceite |
| :--- | :--- | :--- | :--- |
| RF01 | Cadastro de servidores (VPS) | Alta | Informar nome, host, porta, usuário SSH e chave privada. Botão **Testar conexão** valida SSH e presença do Docker. |
| RF02 | Catálogo de cookbooks por stack | Alta | Listar receitas disponíveis (`fastapi-python` e `react-vite` no MVP) e exibir preview dos arquivos gerados (`Dockerfile`, `docker-compose.yml`, `.dockerignore`, workflow GitHub Actions). |
| RF03 | Conexão com GitHub | Alta | Conectar conta via token *fine-grained* (evolução futura: GitHub App) e listar repositórios e branches disponíveis. |
| RF04 | Análise determinística do repositório | Média | Ler manifestos (`package.json`, `pyproject.toml`, `Dockerfile`, `.github/workflows/*`) para sugerir o cookbook e apontar itens ausentes. |
| RF05 | Cadastro e preparo da aplicação | Alta | Vincular repositório, branch, cookbook, servidor, porta e variáveis de ambiente. Gerar os arquivos do cookbook e abrir PR no repositório alvo. |
| RF06 | Deploy automatizado via GHCR | Alta | Push na branch gera imagem `ghcr.io/<org>/<app>:<sha>`, notifica a plataforma e atualiza o container na VPS via SSH. |
| RF07 | Health check pós-deploy | Alta | Validar o endpoint de saúde configurado após subir o container. Se falhar, manter ou restaurar a última versão saudável. |
| RF08 | Histórico, logs e rollback | Alta | Listar deploys com tag, commit, data e status. Exibir logs recentes do container e permitir rollback para uma tag anterior com confirmação. |
| RF09 | Revisão opcional com IA (pós-MVP) | Baixa | Enviar apenas o resumo estruturado da análise (sem `.env` ou segredos) para uma API compatível com OpenAI (ex.: DeepSeek) para sugerir ajustes no CI/CD. |

## 2. Requisitos não funcionais (RNF)

| ID | Requisito | Como atender no MVP |
| :--- | :--- | :--- |
| RNF01 | Proteção de segredos | Chaves SSH, tokens GitHub e variáveis de ambiente criptografados no banco (Fernet) com chave mestra em env. Nenhum segredo retorna em texto puro na API. |
| RNF02 | Execução restrita na VPS | Lista fechada de comandos Docker (`pull`, `compose up -d`, `logs`, `ps`). Não aceitar comandos shell livres do usuário. |
| RNF03 | Execução assíncrona | Deploys rodam em `BackgroundTasks` do FastAPI; frontend acompanha status por polling. |
| RNF04 | Portabilidade | Tratar VPS de forma genérica (host + SSH + Docker). A instância da OCI é usada como ambiente de teste. |
| RNF05 | Custo zero de serviços pagos | Apenas software open source e recursos que o time/empresa já possui (GitHub Actions, GHCR, Docker). |
| RNF06 | Qualidade e CI | Lint, testes e verificação de segredos (Gitleaks) verdes em todo PR. |

## 3. Frentes de trabalho sugeridas

- **Back-end & API:** CRUD de `servers`, `apps` e `deployments`, armazenamento criptografado de segredos, integração GitHub REST e runner SSH restrito.
- **Cookbooks & CI/CD:** templates Jinja2 em `backend/cookbooks/` (`fastapi-python`, `react-vite`; depois `node-nestjs` e `java-spring`), validação de build Docker e workflow GHCR.
- **Front-end & UX:** telas de `Servidores`, `Cookbooks`, `Aplicações` (onboarding + env vars + deploy/rollback/logs) e `Configurações` (GitHub).
- **Segurança & Infra:** proteção das branches, Gitleaks, Bandit, Semgrep, pip-audit, Dockerfile do backend e ambiente de teste na VPS (OCI Ubuntu 24.04).
