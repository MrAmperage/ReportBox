# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — в [AGENTS.md](AGENTS.md).

## Состояние

- `main`: `6e0267cf85ea79773505fb959d718219e619a3ab`, JsonEngine уже слит. [CI 46882227656](https://github.com/MrAmperage/ReportBox/actions/runs/46882227656): backend-тесты успешны, сборка Angular завершилась ошибками шаблонов, deploy пропущен. Последний успешный CI main — [46630964255](https://github.com/MrAmperage/ReportBox/actions/runs/46630964255), коммит `780ce5b871c415515ccddb745f59e23dad55f837`. Ранее подтверждены вход System и смена логина через CLI; остальные ручные сценарии не подтверждены.
- JsonEngine: опубликованы конструктор, схемы организаций, администраторов, пользователей и ролей, общие renderer/form, предпросмотр, SSE. Исправления жизненного цикла профилей, очистки недоступных данных, фильтров, сохранения и проверки JSON вместе с регрессионными тестами и PostgreSQL API-тестом опубликованы в `JsonEngine` (`4c83f5b7dc434554de007c4a0870949de4c17b5e`) и вошли в main. Локальное исправление сборки заменяет устаревший `nz-tabset` на `nz-tabs` (NG-ZORRO 21), закрывает `textarea` и уточняет типы в шаблоне рендерера. Полная сборка исправления, SSE и браузерные сценарии ещё не подтверждены.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Применить исправление сборки поверх текущего main (предпочтительно в отдельной ветке с PR), пройти CI Go/PG и Angular, затем проверить production и ручные сценарии из [JsonEngine](docs/modules/json-engine.md#проверки). Не расширять движок за пределы справочников и их профилей.
2. После согласования — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
