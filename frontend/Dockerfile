# syntax=docker/dockerfile:1.7

# --- Estágio 1: Build ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# O Vite grava este endereço no build. Sem valor, vale o padrão do código.
ARG VITE_API_URL
RUN npm run build

# --- Estágio 2: Runtime (nginx non-root) ---
FROM nginx:stable-alpine AS production

# Cria usuário sem privilégios
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Copia o build e a configuração do Nginx (porta 8080, SPA fallback)
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Ajusta permissões para o usuário non-root
RUN chown -R appuser:appgroup /usr/share/nginx/html && \
    chown -R appuser:appgroup /var/cache/nginx && \
    chown -R appuser:appgroup /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown appuser:appgroup /var/run/nginx.pid

USER appuser
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
