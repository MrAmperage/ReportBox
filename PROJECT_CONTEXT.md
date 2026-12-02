# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — в [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `780ce5b871c415515ccddb745f59e23dad55f837`, [CI 46630964255](https://github.com/MrAmperage/ReportBox/actions/runs/46630964255) успешен. В main находятся административный UI, DataStore/RecycleView с полными справочниками и точечным SSE. Ранее подтверждены вход System и смена логина через CLI; остальные ручные сценарии не подтверждены.
- Рабочая ветка `JsonEngine`: проверенная основа `3cbf0c247fc1300b79ab4ef95afb416681853f5a` (три коммита поверх main). Опубликованы конструктор, схемы организаций, администраторов, пользователей и ролей, общие renderer/form, предпросмотр, SSE. Текущий локальный комплект исправляет жизненный цикл профилей, очистку недоступных данных, скрытые фильтры, редактирование во время сохранения и проверку JSON; добавляет регрессионные тесты и PostgreSQL API-тест. Полная сборка Go/PG и Angular, SSE и браузерные сценарии требуют проверки; комплект не считать опубликованным или прошедшим CI.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Проверить текущий комплект JsonEngine по [контракту и сценариям](docs/modules/json-engine.md#проверки), открыть PR в main, дождаться успешных тестов и сборки. После ручной проверки слить и проверить production. Не расширять движок за пределы справочников и их профилей.
2. После согласования — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
