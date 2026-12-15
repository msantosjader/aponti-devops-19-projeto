# Trilho

Plataforma web para simplificar esteiras de CI/CD em servidores VPS (Ubuntu 24.04 + Docker) já existentes, com receitas por stack (*cookbooks*), scanner determinístico de repositórios (sem IA), deploy real via SSH (com build Docker), logs ao vivo, variáveis de ambiente criptografadas e rollback.

Projeto Integrador — Aponti DevOps (contexto Terabits).

## Estrutura do repositório

```text
.
├── backend/                  # API FastAPI + SQLite + Fernet + SSH
│   ├── app/
│   │   ├── api/v1/           # endpoints (apps, cookbooks, github, servers, webhooks)
│   │   ├── core/             # configurações (pydantic-settings)
│   │   └── services/         # cookbooks, store (SQLite), crypto (Fernet), github, ssh
│   ├── cookbooks/            # receitas de CI/CD por stack (string.Template)
│   │   ├── django/
│   │   ├── fastapi-python/
│   │   ├── nextjs/
│   │   └── react-vite/
│   └── tests/                # testes de integração (SQLite temporário isolado)
├── frontend/                 # Interface React 19 + Vite 8
│   └── src/
│       ├── components/       # Icons, ToastStack, ConfirmModal
│       ├── services/         # cliente REST (api.js)
│       └── styles/           # global.css
├── docs/
│   ├── adr/                  # decisões de arquitetura
│   └── BACKLOG.md
├── REQUISITOS.md             # requisitos do MVP
└── CONTRIBUTING.md           # fluxo de branches e PRs
```

## Pré-requisitos

- **Python 3.13+** e **[uv](https://docs.astral.sh/uv/)**
- **Node.js 22+** e **npm**
- **Cliente `ssh`** no host onde o back-end roda (para testar conexão, detectar portas livres e fazer deploy/rollback)
- **Docker** (apenas se quiser subir uma VPS local de teste)

## Como rodar localmente

### 1. Back-end (FastAPI)

```bash
cd backend
uv sync --locked
cp .env.example .env
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API: `http://127.0.0.1:8000`
- Docs (Swagger): `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`
- Banco local: criado automaticamente em `backend/trilho.db` (ignorado pelo Git).
- Criptografia em repouso (Fernet): usa `TRILHO_ENCRYPTION_KEY` do ambiente ou gera automaticamente `backend/.trilho.key` (`chmod 600`, ignorado pelo Git) para criptografar chave SSH, token do GitHub e valores de variáveis de ambiente.

### 2. Front-end (React + Vite)

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

- Interface: `http://127.0.0.1:5173/`
- Se o back-end estiver desligado, o front entra automaticamente em **modo demo** com dados locais no navegador.

### 3. Conexão com GitHub (opcional, mas necessária para listar repos e clonar privados)

Na aba **GitHub**, informe um **Fine-grained Personal Access Token** com:
- `Metadata: Read-only`
- `Contents: Read and write`
- `Pull requests: Read and write`
- `Secrets: Read and write` *(para sincronizar secrets futuramente)*

O token é validado em `api.github.com`, salvo criptografado no SQLite e nunca devolvido pela API.

## Como testar com uma VPS local (Docker + SSH + Git)

> **Aviso:** montar `/var/run/docker.sock` dá controle do Docker do host para o container. Use **apenas** para teste local.

```bash
# 1. Gerar chave SSH descartável (fora do repositório)
ssh-keygen -t ed25519 -f /tmp/trilho_vps_test -N "" -C "trilho-vps-test"

# 2. Subir container Ubuntu 24.04 com OpenSSH, Docker CLI e Git na porta 2222
docker run -d \
  --name trilho-vps-local \
  -p 2222:22 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  ubuntu:24.04 \
  bash -c "apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y openssh-server docker.io git && \
    mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh && \
    echo 'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/trilho.conf && \
    /usr/sbin/sshd -D"

# 3. Aguardar instalação e instalar a chave pública
docker exec trilho-vps-local mkdir -p /root/.ssh
docker cp /tmp/trilho_vps_test.pub trilho-vps-local:/root/.ssh/authorized_keys
docker exec trilho-vps-local chown root:root /root/.ssh/authorized_keys
docker exec trilho-vps-local chmod 600 /root/.ssh/authorized_keys

# 4. Conferir SSH + Docker + Git (se recusar conexão, aguarde o apt-get terminar)
ssh -i /tmp/trilho_vps_test -p 2222 -o BatchMode=yes -o StrictHostKeyChecking=no root@127.0.0.1 "echo TRILHO_OK && docker --version && git --version"
```

Na aba **Servidores (VPS)** do Trilho, cadastre:
- **Nome:** `vps-local-teste`
- **Host / IP:** `127.0.0.1`
- **Usuário SSH:** `root`
- **Porta SSH:** `2222`
- **Chave privada SSH:** conteúdo de `/tmp/trilho_vps_test`

Clique em **Testar conexão** — o status deve ir para `online` exibindo a versão do Docker.

Para remover o ambiente de teste depois:

```bash
docker rm -f trilho-vps-local
rm -f /tmp/trilho_vps_test /tmp/trilho_vps_test.pub
```

## Verificações de qualidade

```bash
# Back-end
cd backend
uv run ruff check .
uv run ruff format --check .
uv run pytest tests/ -v
uv run bandit -c pyproject.toml -r app

# Front-end
cd frontend
npm run lint
npm run build
npm audit --audit-level=high
```

## Documentação

- [REQUISITOS.md](REQUISITOS.md) — requisitos funcionais e não funcionais do MVP.
- [CONTRIBUTING.md](CONTRIBUTING.md) — regras de branch, PR e revisão.
- [docs/adr/0002-pivot-para-trilho-cicd.md](docs/adr/0002-pivot-para-trilho-cicd.md) — motivo da mudança de escopo.
- [docs/BACKLOG.md](docs/BACKLOG.md) — pendências conhecidas.
