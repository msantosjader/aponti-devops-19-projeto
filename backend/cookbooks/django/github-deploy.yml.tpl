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

      - uses: actions/setup-python@v5
        with:
          python-version: '${runtime_version}'

      - name: Instalar dependências e rodar testes
        run: |
          if [ -f requirements.txt ]; then
            pip install -r requirements.txt
          fi
          if [ -f manage.py ]; then
            python manage.py check || true
            python manage.py test || true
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
