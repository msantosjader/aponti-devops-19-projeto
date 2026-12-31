# Guia de Teste Local — Trilho

Como subir o **Trilho** (frontend + backend + e-mail de login via Mailpit) na sua máquina para testes, sem precisar de servidor externo nem SMTP real.

## 1. Subir o Mailpit (e-mails de Magic Link)

O repositório já inclui um `docker-compose.dev.yml` com o Mailpit:

```bash
docker compose -f docker-compose.dev.yml up -d
```

- **SMTP local:** `127.0.0.1:1025`
- **Caixa de entrada (navegador):** `http://localhost:8025`

*(Se você já tiver outro Mailpit rodando em portas diferentes, basta ajustar `SMTP_HOST` e `SMTP_PORT` no `backend/.env`.)*

## 2. Configurar e subir o Backend (FastAPI)

Dentro de `backend/`, crie o arquivo `.env` (ignorado pelo Git) a partir de `backend/.env.example`:

```bash
cd backend
cp .env.example .env
```

Gere as chaves locais obrigatórias para login e criptografia de segredos:

```bash
# JWT_SECRET
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"

# ENCRYPTION_KEY (Fernet)
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Preencha `JWT_SECRET`, `ENCRYPTION_KEY` e `ADMIN_EMAIL` (ex.: `admin@example.com`) no `backend/.env`. Depois rode as migrations e suba a API:

```bash
uv sync --locked
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- **Documentação interativa (Swagger):** `http://127.0.0.1:8000/docs`
- O primeiro admin (`ADMIN_EMAIL`) é criado automaticamente na subida da API caso ainda não exista nenhum admin no banco.

## 3. Subir o Frontend (React + Vite)

Em outro terminal, na raiz do repositório:

```bash
npm --prefix frontend ci
npm --prefix frontend run dev -- --port 5173
```

- Acesse **`http://localhost:5173/`** (use `localhost`, não `127.0.0.1`, para bater com `FRONTEND_URL` no CORS).
- Informe o e-mail de `ADMIN_EMAIL` e clique em **Enviar link de acesso**.
- Abra o **Mailpit** em `http://localhost:8025`, clique no Magic Link recebido e pronto.

> **Em modo dev**, o link também é impresso no log do backend caso o SMTP não esteja disponível.

## 4. Testar SSH e deploy em uma VPS simulada no Docker (opcional)

Para testar cadastro de VPS, telemetria SSH, deploy, logs e rollback sem pagar por um servidor:

1. Gere uma chave SSH exclusiva para teste:

   ```bash
   ssh-keygen -t ed25519 -f /tmp/trilho_vps_test -N "" -C "trilho-vps-test"
   ```

2. Suba um container Ubuntu com `openssh-server` e Docker (ou Docker-in-Docker) expondo a porta `2222` e adicione `/tmp/trilho_vps_test.pub` em `/root/.ssh/authorized_keys` com permissão `600`.
3. Cadastre no painel do Trilho: host `127.0.0.1`, porta `2222`, usuário `root` e o conteúdo da chave privada `/tmp/trilho_vps_test`.

### Limitações do container local

Uma VPS simulada em container **não** valida tudo que acontece em produção. Em particular, não substitui um teste real para:

- Regras de firewall (**UFW**)
- **Nginx** com domínio público (DNS `A`/`AAAA`)
- Emissão e renovação de certificados **HTTPS (Let's Encrypt)**

## 5. Validar o fluxo completo em uma VPS real (OpenTofu)

Para validar o preparo inicial completo (Docker, Docker Compose, Nginx, Certbot, UFW e usuário `deploy`), use o template **OpenTofu** (open source, MPL-2.0) em [`infra/terraform/README.md`](../infra/terraform/README.md).
