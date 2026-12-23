# Aplicação de referência

Aplicação mínima para testar a plataforma do commit ao rollback e servir de modelo para outros repositórios.

| Rota | Resposta |
|---|---|
| `GET /health` | `200 {"status": "ok"}` |
| `GET /` | versão (commit) no ar e o valor da variável `MESSAGE` |

```bash
npm test    # Node 24 ou mais novo
npm start   # http://localhost:3000
```

## O que a plataforma espera de uma aplicação

1. Um `Dockerfile`, com a aplicação escutando em uma porta fixa.
2. Uma rota de health check que responda `200` quando estiver pronta.
3. Configuração só por variáveis de ambiente.
4. Uma imagem `ghcr.io/<org>/<repo>:<sha completo>` para **cada commit** enviado às branches de deploy.

## Usar em outro repositório

Copie `.github/workflows/publish-ghcr.yml` e ajuste:

- `APP_DIR`: pasta do `Dockerfile` (`.` se estiver na raiz), `APP_PORT` e `HEALTH_PATH`;
- o passo **Testes**;
- as branches em `push` e os caminhos em `pull_request`.

O workflow usa o token do próprio GitHub Actions; não é preciso criar segredos.

## Roteiro de validação da plataforma

Neste monorepo, a imagem publicada com o nome do repositório é a desta aplicação.

1. Cadastre a aplicação com a branch `develop`, porta `3000` e health check `/health`.
2. Faça o deploy. Em `GET /`, na VPS, `version` deve ser o último commit da branch.
3. Crie a variável `MESSAGE` e faça outro deploy: a mensagem deve mudar.
4. Crie `FAIL_HEALTH=true` e faça outro deploy: ele deve falhar, e a versão anterior continuar no ar.
5. Remova `FAIL_HEALTH` e faça rollback para o primeiro deploy.
