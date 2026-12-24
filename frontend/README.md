# Aponti DevOps — Frontend

Interface web construída com React e Vite para o assistente conversacional de infraestrutura.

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

Aplicação disponível em `http://localhost:3000`.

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
