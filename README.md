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
