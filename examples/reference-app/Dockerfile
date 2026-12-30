FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f

WORKDIR /app
COPY package.json server.js ./

# Commit que gerou a imagem, informado pelo workflow. Fica por último para não invalidar o cache.
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION

USER node
EXPOSE 3000
CMD ["node", "server.js"]
