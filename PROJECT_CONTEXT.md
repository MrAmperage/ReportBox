# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — в [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `8d96a426a8ed1a9eb8bb7ac8da8d641e64ce9054`, [CI 46883515933](https://github.com/MrAmperage/ReportBox/actions/runs/46883515933) успешен. JsonEngine и исправление сборки вошли в main. Ранее подтверждены вход System и смена логина через CLI; остальные ручные сценарии не подтверждены.
- Локальный комплект (предлагаемая ветка `JsonEngineSources` от указанного main): frontend-реестр `directorySources` регистрирует фабрики DataStore организаций, администраторов, пользователей, ролей и служебного каталога полномочий, разрешённые REST-операции и связь с организацией. Существующие адаптеры используют реестр; бизнес-валидация остаётся у владельцев. Регистрация не открывает источники. 14/14 локально доступных pure-тестов (JsonEngine и реестр) успешны; полная Angular-сборка и браузерные проверки не выполнены, комплект не опубликован.
- Согласованная целевая архитектура JsonEngine: [контракт и состояние перехода](docs/modules/json-engine.md#целевой-контракт). Схемы по UUID, `name`, `schema` JSONB, даты; источник внутри JSON; последнее сохранение побеждает, без ревизий/reset/default-заготовок; пункты меню по UUID, один источник — несколько схем. Новый универсальный REST CRUD прикладных сущностей не нужен. Текущий совместимый комплект не меняет модель БД/API схем, начальные схемы, конструктор и статическое меню; их переработка ещё не реализована.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Опубликовать комплект реестра в отдельной ветке, пройти CI и проверить существующие четыре справочника (CRUD, SSE, контекст организации). Затем реализовать целевое хранение схем по UUID, создание/удаление, универсальные адаптеры и подключение схем к меню; сохранить существующие JSON и UUID при переходе. Не считать весь целевой контракт реализованным до завершения этих задач. Не расширять движок за пределы справочников.
2. После согласования — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
