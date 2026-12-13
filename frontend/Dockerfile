# syntax=docker/dockerfile:1

# ---- Build stage: type-check and bundle the React app ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Runtime stage: nginx serves the static files and proxies /api and /ws to the backend ----
FROM nginx:1.29-alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# Address of the Spring Boot service; the same name resolves in Docker Compose and in Kubernetes.
ENV BACKEND_URL=http://backend:8080
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://localhost/healthz || exit 1
