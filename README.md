# Trilho

Plataforma web para simplificar esteiras de CI/CD em servidores VPS (Ubuntu 24.04 + Docker) já existentes, com receitas por stack (*cookbooks*), build e publicação de imagens no GHCR, deploy automatizado, logs, variáveis de ambiente e rollback.

Projeto Integrador — Aponti DevOps (contexto Terabits).

## Estrutura do repositório

```text
.
├── backend/                  # API FastAPI + cookbooks Jinja2
│   ├── app/
│   │   ├── api/v1/           # endpoints e schemas HTTP
│   │   ├── core/             # configurações (pydantic-settings)
│   │   └── services/         # lógica de cookbooks e estado em memória/SQLite
│   ├── cookbooks/            # receitas de CI/CD por stack
│   │   ├── fastapi-python/
│   │   └── react-vite/
│   └── tests/
├── frontend/                 # Interface React + Vite
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── services/
│       └── styles/
├── docs/
│   ├── adr/                  # decisões de arquitetura
│   └── BACKLOG.md
├── REQUISITOS.md             # requisitos do MVP
└── CONTRIBUTING.md           # fluxo de branches e PRs
```

## Como rodar localmente

### Back-end (Python 3.13 + `uv`)

```bash
cd backend
uv sync --locked
cp .env.example .env
uv run uvicorn app.main:app --reload
```

API em `http://127.0.0.1:8000` e documentação em `http://127.0.0.1:8000/docs`.

### Front-end (React + Vite)

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Interface em `http://localhost:5173`.

## Como testar com uma VPS local (Docker + SSH)

```bash
# 1. Gerar chave SSH descartável (fora do repositório)
ssh-keygen -t ed25519 -f /tmp/trilho_vps_test -N "" -C "trilho-vps-test"

# 2. Subir container Ubuntu 24.04 com OpenSSH na porta 2222
docker run -d \
  --name trilho-vps-local \
  -p 2222:22 \
  ubuntu:24.04 \
  bash -c "apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y openssh-server && \
    mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh && \
    echo 'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/trilho.conf && \
    /usr/sbin/sshd -D"

# 3. Instalar a chave pública no container
docker exec trilho-vps-local mkdir -p /root/.ssh
docker cp /tmp/trilho_vps_test.pub trilho-vps-local:/root/.ssh/authorized_keys
docker exec trilho-vps-local chown root:root /root/.ssh/authorized_keys
docker exec trilho-vps-local chmod 600 /root/.ssh/authorized_keys

# 4. Conferir conexão
ssh -i /tmp/trilho_vps_test -p 2222 -o StrictHostKeyChecking=no root@127.0.0.1 "echo ok"
```

Na aba **Servidores (VPS)** do Trilho, cadastre `127.0.0.1`, porta `2222`, usuário `root` e o conteúdo de `/tmp/trilho_vps_test`.

Para remover depois: `docker rm -f trilho-vps-local && rm -f /tmp/trilho_vps_test /tmp/trilho_vps_test.pub`.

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
```

## Documentação

- [REQUISITOS.md](REQUISITOS.md) — requisitos funcionais e não funcionais do MVP.
- [CONTRIBUTING.md](CONTRIBUTING.md) — regras de branch, PR e revisão.
- [docs/adr/0002-pivot-para-trilho-cicd.md](docs/adr/0002-pivot-para-trilho-cicd.md) — motivo da mudança de escopo.
