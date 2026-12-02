# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила и обязательные ограничения — в [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `780ce5b871c415515ccddb745f59e23dad55f837`, [CI 46630964255](https://github.com/MrAmperage/ReportBox/actions/runs/46630964255) успешен. В main находятся административный UI, DataStore/RecycleView с полными справочниками и точечным SSE, исправление приведения типа DataStore. Ранее пользователь подтвердил вход System и смену логина через CLI; остальные ручные сценарии не подтверждены.
- Ветка `JsonEngine` (`6e210448b032b2c21033537009224af07c48d256`) опубликована пользователем от проверенного main; исходный кандидат содержит схему организаций и конструктор, CI ветки на момент проверки отсутствует. Новый локальный комплект переносит администраторов, пользователей и роли на SchemaRenderer, добавляет зарегистрированные схемы, формы с выбором ролей/полномочий и паролями, раздельную выдачу схем и SSE по правам чтения, общий предпросмотр со связанными схемами. Все четыре справочника используют JsonEngine в локальном кандидате. Комплект ещё не опубликован. Удаляется устаревший `frontend/src/app/modules/json-engine/organization-preview.ts`. Контракт — [JsonEngine](docs/modules/json-engine.md); дизайн — [конструктор](docs/design/pages/json-engine.md). Никаких дополнительных типов схем, черновиков, публикации или истории. Локальные pure-тесты frontend (25/25) и изолированные Go-тесты валидации/начальных схем прошли. Полная Angular/Go/PG сборка, SSE-интеграция и браузерные проверки требуют CI и среды проекта; не считать их подтверждёнными.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Применить новый комплект в существующей ветке `JsonEngine`, удалить устаревший файл предпросмотра, сверить опубликованные изменения и провести CI/ручные сценарии из [JsonEngine](docs/modules/json-engine.md#проверки). Исправить ошибки до слияния в main. Не расширять движок за пределы справочников и их профилей.
2. После согласования — другие прикладные модули: Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
