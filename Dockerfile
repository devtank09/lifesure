# Generic image for any backend app in the monorepo.
#   docker build --build-arg APP_DIR=services/user-service -t lifesure/user-service .
FROM node:24-alpine

# openssl is needed by the Prisma query engine
RUN apk add --no-cache openssl

WORKDIR /app
ARG APP_DIR
ENV NODE_ENV=production

# Workspace manifests + sources (node_modules, docs and .env files are excluded by .dockerignore)
COPY package.json package-lock.json ./
COPY packages ./packages
COPY gateway ./gateway
COPY services ./services
COPY frontend/package.json ./frontend/package.json

RUN npm ci --omit=dev --workspace=${APP_DIR} && npm cache clean --force

# Generate the Prisma client for services that use PostgreSQL
RUN if [ -f "${APP_DIR}/prisma/schema.prisma" ]; then cd "${APP_DIR}" && npx prisma generate; fi

WORKDIR /app/${APP_DIR}
RUN chown -R node:node /app/${APP_DIR}
USER node

HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1

CMD ["npm", "run", "start:docker"]
