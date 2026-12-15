FROM node:${runtime_version}-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:${runtime_version}-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:${runtime_version}-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=${port}

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --from=builder --chown=appuser:appgroup /app/package*.json ./
COPY --from=builder --chown=appuser:appgroup /app/node_modules ./node_modules
COPY --from=builder --chown=appuser:appgroup /app/.next ./.next
COPY --from=builder --chown=appuser:appgroup /app/public ./public

USER appuser
EXPOSE ${port}

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${port}${healthcheck_path} || exit 1

CMD ["npm", "run", "start"]
