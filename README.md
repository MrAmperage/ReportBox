# ReportBox

Система диспетчеризации промышленного транспорта. Модульный монолит Go + Angular, единый Docker-образ, PostgreSQL отдельно.

## Запуск

Требуются Docker и Compose v2. Для локальной разработки также нужны Go 1.27 и Node.js 24. Lock-файлы зависимостей хранятся в репозитории.

```sh
cp .env.example .env
# Установить собственный POSTGRES_PASSWORD и AUTH_BOOTSTRAP_PASSWORD в .env.
docker compose up --build -d
```

При изменении зависимостей используйте `sh scripts/bootstrap.sh`, сохраните обновлённые lock-файлы. Для проверки используйте `go test -mod=readonly ./...` в `backend` и `npm ci && node --test tests/*.test.mjs && npm run build` в `frontend` (Node 24). Для интеграционного теста Authentication нужна отдельная тестовая БД.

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
| `AUTH_BOOTSTRAP_LOGIN` | `system` | Логин начальной System |
| `AUTH_BOOTSTRAP_PASSWORD` | Обязателен при первом запуске | Уникальный пароль System, от 4 символов до 1024 байт (рекомендуется длинный случайный пароль) |
| `AUTH_COOKIE_SECURE` | `false` (локально) | Для HTTPS установить `true` |

Go формирует DSN из параметров с URL-кодированием. `DATABASE_URL` не используется. Для пароля с `$` или `#` используйте корректное quoting в `.env` (например, одинарные кавычки для буквального значения). Не публикуйте `.env` или DSN. `disable` предназначен для локального Compose; для внешней БД настройте защищённое соединение (предпочтительно `verify-full` и доверенный CA). `POSTGRES_PORT` задаёт порт назначения, а не меняет порт встроенного сервиса PostgreSQL (5432).

При существующем томе изменение `POSTGRES_PASSWORD`, `POSTGRES_USER` или `POSTGRES_DB` не меняет уже созданные пароль, роль или базу. Согласуйте настройки с существующей БД. Для одноразовой тестовой установки можно осознанно пересоздать том; это удалит данные.

Первоначальный System создаётся только при отсутствии активной системной учётной записи. После успешного входа удалить `AUTH_BOOTSTRAP_PASSWORD` из `.env` и выполнить `docker compose up -d --force-recreate reportbox`. Изменение переменной не сбрасывает существующий пароль. Пароль и cookie не публиковать. Для генерации пароля можно использовать `openssl rand -hex 24`.

- UI (страница входа и начальная защищённая оболочка): http://localhost:8080/
- API: http://localhost:8080/api/status
- Health: http://localhost:8080/health/live и /health/ready

`docker compose down` сохраняет данные. `docker compose down -v` удаляет данные PostgreSQL; используйте только для одноразовой тестовой БД. PostgreSQL не публикует порт наружу. Для локальной разработки backend вне Compose задайте параметры `POSTGRES_*` в окружении процесса (Go сам `.env` не читает), обеспечьте сетевую доступность БД, например через локальный override с loopback-портом. По умолчанию Go использует `POSTGRES_HOST=localhost`. При пустом `FRONTEND_DIR` статика отключена. Angular dev server (`npm start`) проксирует API на localhost:8080.

API аутентификации и управления предприятиями описан в [Authentication](docs/modules/authentication.md). Реализованы страница входа и начальная защищённая оболочка; интерфейсы управления предприятиями, ролями и пользователями ещё не реализованы. См. [AuthenticationFrontend](docs/modules/authentication-frontend.md).

## Автодеплой

GitHub Actions собирает и публикует `mramperage/reportbox` при обновлении `main`, затем развёртывает образ по digest через SSH. CI включает тесты Go и отдельный PostgreSQL для интеграционного теста, Docker-сборку с Node-тестами и проверку health. Серверный Compose отдельно от локального. Настройка, секреты, диагностика и ручной откат описаны в [развёртывании](docs/deployment.md). Статус обновлённого workflow см. там же.

См. [дизайн](docs/design/README.md), [архитектуру](docs/architecture.md), [правила](AGENTS.md) и [контекст](PROJECT_CONTEXT.md).
