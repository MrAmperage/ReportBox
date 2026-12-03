# ReportBox

Система диспетчеризации промышленного транспорта. Модульный монолит Go + Angular, единый Docker-образ, PostgreSQL отдельно.

## Быстрый запуск

Docker и Compose v2:

```sh
cp .env.example .env
# Задать собственные POSTGRES_PASSWORD и AUTH_BOOTSTRAP_PASSWORD.
docker compose up --build -d
```

UI: http://localhost:8080/ · API: `/api/status` · Health: `/health/live`, `/health/ready`. Первый вход по умолчанию — `system` с заданным bootstrap-паролем. После первого входа удалить bootstrap-пароль из `.env` и пересоздать контейнер приложения. Не удалять том PostgreSQL.

Полная [конфигурация, локальная разработка, тесты, автодеплой и восстановление](docs/deployment.md), включая [локальные команды смены логина и сброса пароля System](docs/deployment.md#административные-команды).

## Документация

| Раздел | Содержание |
|---|---|
| [AGENTS.md](AGENTS.md) | Постоянные правила разработки |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Актуальное состояние и следующий этап |
| [Архитектура](docs/architecture.md) | Стек, границы модулей, инфраструктура |
| [Развёртывание](docs/deployment.md) | Настройка, CI/CD, диагностика и откат |
| [Enterprise](docs/modules/enterprise.md) | Модель предприятия и внутренний API |
| [Authentication](docs/modules/authentication.md) | Полномочия, сессии и REST API |
| [AuthenticationFrontend](docs/modules/authentication-frontend.md) | Авторизация в Angular |
| [Workspace](docs/modules/workspace.md) | Защищённая оболочка и навигация |
| [DataStore](docs/modules/data-store.md) | Ленивые источники данных и RecycleView |
| [EnterpriseFrontend](docs/modules/enterprise-frontend.md) | Управление организациями, пользователями и ролями |
| [Schemas](docs/modules/schemas.md) | Серверное хранение JSON-конфигураций и ссылки |
| [JsonEngine](docs/modules/json-engine.md) | Движок справочников и профилей |
| [Events](docs/modules/events.md) | Event Bus и SSE |
| [Дизайн](docs/design/README.md) | Правила интерфейсов, тексты и макеты |
| [Будущие модули](docs/planned-modules.md) | План и открытые вопросы |
