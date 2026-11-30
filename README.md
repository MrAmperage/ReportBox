# ReportBox

Система диспетчеризации промышленного транспорта. Модульный монолит Go + Angular, единый Docker-образ, PostgreSQL отдельно.

## Запуск Core

Требуются Docker и Compose v2. Для локальной разработки также нужны Go 1.27 и Node.js 24. Lock-файлы зависимостей хранятся в репозитории.

```sh
cp .env.example .env
# Установить собственный POSTGRES_PASSWORD в .env.
docker compose up --build -d
```

При изменении зависимостей используйте `sh scripts/bootstrap.sh`, сохраните обновлённые lock-файлы. Для проверки используйте `go test ./...` в `backend` и `npm ci && npm run build` в `frontend`.

## Конфигурация

| Переменная | По умолчанию в Compose | Назначение |
|---|---|---|
| `POSTGRES_HOST` | `postgres` | Адрес БД (имя сервиса в Compose) |
| `POSTGRES_PORT` | `5432` | Порт подключения к БД |
| `POSTGRES_DB` | `reportbox` | Имя БД |
| `POSTGRES_USER` | `reportbox` | Пользователь БД |
| `POSTGRES_PASSWORD` | Обязательна | Пароль БД, задаётся один раз |
| `POSTGRES_SSLMODE` | `disable` | Режим TLS |
| `HTTP_PORT` | `8080` | Опубликованный HTTP-порт |
| `LOG_LEVEL` | `info` | Уровень логов |

Go формирует DSN из параметров с URL-кодированием. `DATABASE_URL` не используется. Для пароля с `$` или `#` используйте корректное quoting в `.env` (например, одинарные кавычки для буквального значения). Не публикуйте `.env` или DSN. `disable` предназначен для локального Compose; для внешней БД настройте защищённое соединение (предпочтительно `verify-full` и доверенный CA). `POSTGRES_PORT` задаёт порт назначения, а не меняет порт встроенного сервиса PostgreSQL (5432).

При существующем томе изменение `POSTGRES_PASSWORD`, `POSTGRES_USER` или `POSTGRES_DB` не меняет уже созданные пароль, роль или базу. Согласуйте настройки с существующей БД. Для одноразовой тестовой установки можно осознанно пересоздать том; это удалит данные.

- UI: http://localhost:8080/
- API: http://localhost:8080/api/status
- Health: http://localhost:8080/health/live и /health/ready

`docker compose down` сохраняет данные. `docker compose down -v` удаляет данные PostgreSQL; используйте только для одноразовой тестовой БД. PostgreSQL не публикует порт наружу. Для локальной разработки backend вне Compose задайте параметры `POSTGRES_*` в окружении процесса (Go сам `.env` не читает), обеспечьте сетевую доступность БД, например через локальный override с loopback-портом. По умолчанию Go использует `POSTGRES_HOST=localhost`. При пустом `FRONTEND_DIR` статика отключена. Angular dev server (`npm start`) проксирует API на localhost:8080.

См. [архитектуру](docs/architecture.md), [правила](AGENTS.md) и [контекст](PROJECT_CONTEXT.md).
