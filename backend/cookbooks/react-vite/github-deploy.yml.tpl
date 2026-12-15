name: Deploy (${app_name})

on:
  push:
    branches: [${branch}]

permissions:
  contents: read
  packages: write

jobs:
  test-and-build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '${runtime_version}'
          cache: 'npm'

      - name: Instalar, lint, testes e build
        run: |
          npm ci
          npm run lint --if-present
          npm test --if-present
          npm run build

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
