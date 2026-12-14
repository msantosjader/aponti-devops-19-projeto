# Aponti DevOps — Front-end

Interface web construída com React e Vite para o assistente conversacional de infraestrutura.

## 🧱 Stack

- **React** + **Vite** (JavaScript/JSX; migração para TypeScript planejada)
- **Qualidade:** ESLint e Prettier
- **Container:** Docker (Nginx Alpine, usuário não privilegiado na porta `8080`)

## 🚀 Setup Local

```bash
cd front-end
npm ci
cp .env.example .env
npm run dev
```

Aplicação disponível em `http://localhost:5173`.

## 🧪 Verificações

```bash
npm run lint
npm run build
```

## 🐳 Docker

```bash
cd front-end
docker build -t aponti-frontend .
docker run -d --name aponti-frontend -p 8080:8080 aponti-frontend
```
