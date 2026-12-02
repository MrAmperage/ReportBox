# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `8d96a426a8ed1a9eb8bb7ac8da8d641e64ce9054`, CI [46883515933](https://github.com/MrAmperage/ReportBox/actions/runs/46883515933) успешен. Ранее подтверждены вход System и смена логина через CLI; остальные ручные сценарии не подтверждены.
- Ветка `JsonEngineSources` на `a0db695c80da30d298ce176fefa6a9fe3f3db166`, CI не запускался. Локальный комплект очистки подготовлен поверх неё.
- Backend-модуль `schemas` заменяет `jsonengine`; таблица `schemas`, UUID/name/JSONB/даты, `json.RawMessage`, `/api/schemas`, `schema.manage`, `schema.changed` и отдельные читательские события. Backend знает только политику чтения и зарезервированные ссылки `schemaId`, не структуру интерфейса. Без обратной совместимости: старые конфигурации не импортируются и не удаляются, актуальные записи сохраняются. [Schemas](docs/modules/schemas.md).
- JsonEngine исключительно frontend: тип `dictionary`, один JsonEngineComponent, метаданные и поведение в локальном реестре источников DataStore. Нет `/api/json-engine/sources`, `definition` в DTO, исходных схем или ревизий. Невалидная схема не рендерится, конструктор поддерживает исправление JSON известного источника. [JsonEngine](docs/modules/json-engine.md).
- Динамическое меню `group/schema/component`; allowlist компонентов проверяется сервером и frontend, System-конструкторы статические, пустое меню инициализируется без импорта схем; маршрут конструктора `schema-designer`. [Workspace](docs/modules/workspace.md).
- Для комплекта очистки повторно пройдены 28 локальных pure-тестов Node; изменённые Go-файлы отформатированы. Строгая проверка типов чистых модулей с локальными декларациями зависимостей была выполнена для предыдущего комплекта. Go 1.27, внешние Go-зависимости, PostgreSQL и Angular production build недоступны локально; Go/PG тесты и визуальная проверка не выполнены. Перед production обязательны CI, проверка запуска на копии БД и backup.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. PR/CI нового комплекта, Go/PG и Angular build, проверка запуска на копии БД, старт с пустой БД, System-конструкторы, все четыре справочника, связи по UUID, LWW, меню и SSE, ограничения доступа. Перед production backup; прежний бинарник не совместим с новой структурой схем.
2. После согласования — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
