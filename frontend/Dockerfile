# Built from the repo root: docker build -f frontend/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY gateway/package.json ./gateway/package.json
COPY services ./services
COPY frontend ./frontend
RUN npm ci --workspace=frontend --ignore-scripts
RUN npm run build --workspace=frontend

FROM caddy:2-alpine
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
