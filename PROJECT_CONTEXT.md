# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила и обязательные ограничения — в [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `780ce5b871c415515ccddb745f59e23dad55f837`, [CI 46630964255](https://github.com/MrAmperage/ReportBox/actions/runs/46630964255) успешен. В main находятся административный UI, DataStore/RecycleView с полными справочниками и точечным SSE, исправление приведения типа DataStore. Ранее пользователь подтвердил вход System и смену логина через CLI; остальные ручные сценарии не подтверждены.
- Локальный кандидат JsonEngine основан на этом main; на момент проверки ветка `JsonEngine` отсутствует. Реализован первый источник `organizations`: хранение JSONB, валидация, управление System, SSE, список, профиль, форма и независимый конструктор. Пользователи, роли и связанный справочник администраторов не переведены. Пользователь установил обязательное правило: все прикладные справочники создаются через JsonEngine, включая связанные. Перенос оставшихся административных справочников обязателен для завершения этапа; не считать его выполненным. Дополнительные типы схем, черновики, публикация и история исключены. Контракт — [JsonEngine](docs/modules/json-engine.md); дизайн — [конструктор](docs/design/pages/json-engine.md). Кандидат не опубликован. Полная Angular/Go/PG сборка и браузерные проверки требуют CI и среды проекта.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Создать ветку `JsonEngine` от проверенного main, применить кандидат, проверить CI и ручные сценарии из [JsonEngine](docs/modules/json-engine.md#проверки). Исправить ошибки сборки; затем перенести администраторов, пользователей и роли на общий рендерер с сохранением всех операций и разграничения полномочий, проверить CI и ручные сценарии до завершения этапа. Не расширять движок за пределы справочников и их профилей.
2. После согласования — другие прикладные модули: Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
