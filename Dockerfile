FROM node:24-bookworm-slim AS frontend-build
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN node --test tests/*.test.mjs
RUN npm run build

FROM golang:1.27-bookworm AS backend-build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -mod=readonly -trimpath -o /out/reportbox ./cmd/reportbox

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* && groupadd -g 10001 reportbox && useradd -u 10001 -g 10001 -M reportbox
WORKDIR /app
COPY --from=backend-build /out/reportbox /app/reportbox
COPY --from=frontend-build /src/dist/reportbox/browser/ /app/frontend/
ENV FRONTEND_DIR=/app/frontend HTTP_ADDRESS=:8080
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s CMD curl --fail --silent http://127.0.0.1:8080/health/ready || exit 1
ENTRYPOINT ["/app/reportbox"]
