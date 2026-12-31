# Aponti DevOps — Frontend

Interface web da plataforma de deploy, construída com React e Vite.

## 🧱 Stack

- **React** + **Vite** (TypeScript)
- **Qualidade:** ESLint e Prettier
- **Container:** Docker (Nginx Alpine, usuário não privilegiado na porta `8080`)

## 🚀 Setup Local

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Aplicação disponível em `http://localhost:5173`.

As telas usam a API de verdade: deixe o backend rodando (veja `backend/README.md`). Se ele não
estiver em `http://127.0.0.1:8000`, ajuste `VITE_API_URL` no `.env`. No backend, `FRONTEND_URL`
precisa ser igual ao endereço que aparece no navegador.

Para entrar, use o e-mail de `ADMIN_EMAIL`. Em desenvolvimento, o link de acesso também aparece no
log do backend.

## 🧪 Verificações

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## 🐳 Docker

```bash
cd frontend
docker build -t aponti-frontend .
docker run -d --name aponti-frontend -p 8080:8080 aponti-frontend
```
