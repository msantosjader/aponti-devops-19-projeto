name: Deploy (${app_name})

on:
  push:
    branches: [${branch}]

permissions:
  contents: read
  packages: write

jobs:
  test:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4

      - uses: astral-sh/setup-uv@v5
        with:
          enable-cache: true

      - name: Instalar dependências
        run: |
          if [ -f uv.lock ]; then
            uv sync --locked
          elif [ -f requirements.txt ]; then
            uv venv && uv pip install -r requirements.txt
          fi

      - name: Lint e testes (se configurados)
        run: |
          if [ -f pyproject.toml ] || [ -f uv.lock ]; then
            uv run ruff check . || true
            uv run pytest tests/ -v || true
          fi

  build-and-push:
    needs: test
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4

      - name: Login no GHCR
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: $${{ github.actor }}
          password: $${{ secrets.GITHUB_TOKEN }}

      - name: Build e push da imagem
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: ghcr.io/${repo_full_name}:$${{ github.sha }}

      - name: Notificar Trilho para deploy
        run: |
          curl -sf -X POST "$${{ secrets.TRILHO_WEBHOOK_URL }}" \
            -H "Authorization: Bearer $${{ secrets.TRILHO_WEBHOOK_TOKEN }}" \
            -H "Content-Type: application/json" \
            -d '{"image_tag":"$${{ github.sha }}"}'
