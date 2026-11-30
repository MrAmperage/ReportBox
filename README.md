# ReportBox

Система диспетчеризации промышленного транспорта. Модульный монолит Go + Angular, единый Docker-образ, PostgreSQL отдельно.

## Запуск Core

Требуются Go 1.27, Node.js 24, Docker с Compose v2. Для первичной подготовки исходников:

```sh
sh scripts/bootstrap.sh
cp .env.example .env
# Установить собственный пароль и согласованный DATABASE_URL в .env.
docker compose up --build -d
```

`bootstrap.sh` создаёт `backend/go.sum` и `frontend/package-lock.json`; включите оба файла (и обновлённый `go.mod`) в первый коммит. До генерации lock-файлов Docker-сборка намеренно не запускается. Далее используйте `go test ./...` в `backend` и `npm ci && npm run build` в `frontend`.

- UI: http://localhost:8080/
- API: http://localhost:8080/api/status
- Health: http://localhost:8080/health/live и /health/ready

`docker compose down` останавливает контейнеры, сохраняя данные. `docker compose down -v` удаляет данные PostgreSQL; используйте только осознанно для одноразовой тестовой БД. PostgreSQL не публикует порт наружу. Для отдельной локальной разработки backend задайте доступный ему `DATABASE_URL` (например, через дополнительный локальный compose override с loopback-портом); при пустом `FRONTEND_DIR` статика отключена. Angular dev server (`npm start`) проксирует API на localhost:8080.

См. [архитектуру](docs/architecture.md), [правила](AGENTS.md) и [контекст](PROJECT_CONTEXT.md).
