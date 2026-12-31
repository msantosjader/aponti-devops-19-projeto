# syntax=docker/dockerfile:1.7

# --- Estágio 1: dependências, exatamente como no uv.lock ---
FROM ghcr.io/astral-sh/uv:0.13.10 AS uv

FROM python:3.13-slim AS builder
WORKDIR /srv
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

# --- Estágio 2: execução, com usuário sem privilégios ---
FROM python:3.13-slim
WORKDIR /srv
RUN useradd --system --uid 10001 --home-dir /srv --shell /usr/sbin/nologin aponti
COPY --from=builder /srv/.venv ./.venv
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
ENV PATH=/srv/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

USER aponti
EXPOSE 8000
# Um só worker: ao iniciar, a API marca como falhos os deploys que estavam em andamento.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
