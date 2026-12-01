# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила и обязательные ограничения — в [AGENTS.md](AGENTS.md).

## Состояние

- В `main` (`cd3d6040833513161b5ee3654b45a30356dec976`) находятся Core, Enterprise, Authentication, Events, AuthenticationFrontend, Infrastructure, AdminCLI. [GitHub Actions 46612550086](https://github.com/MrAmperage/ReportBox/actions/runs/46612550086): сборка, тесты, публикация и SSH-деплой успешны. Пользователь подтвердил вход System и успешную смену логина через CLI. Остальные ручные браузерные сценарии не подтверждены. Вход и уникальность логина чувствительны к регистру; команды — в [развёртывании](docs/deployment.md#административные-команды).
- Ветка `EnterpriseFrontend` (`8cb7cf84774754451804b0a3e537b993d934c867`) содержит административный UI, Header, Sidebar, RecycleView и DataStore. Согласованы «Организации» и центральные модальные редакторы. Новый локальный комплект меняет справочники на полную загрузку без серверной пагинации, точечные REST-запросы и SSE-событие для System. Схема БД неизменна. Этот комплект ещё не опубликован. Node-тесты 23/23, синтаксис 33 TypeScript-файлов проверен; Go/PG и Angular build, браузерные сценарии требуют CI/локальной среды проекта. Контракты — [Workspace](docs/modules/workspace.md), [DataStore](docs/modules/data-store.md), [EnterpriseFrontend](docs/modules/enterprise-frontend.md); макет — [организации](docs/design/pages/organizations.md).
- Production-конфигурация — в [развёртывании](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production требуется `AUTH_COOKIE_SECURE=true`; секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Проверить и слить `EnterpriseFrontend` после Angular/CI сборки и ручных сценариев из [EnterpriseFrontend](docs/modules/enterprise-frontend.md#проверка); проверить production. Не считать локальный кандидат опубликованным.
2. Transport, EGTS, Telemetry, Dispatching; затем интеграции и отчёты. Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции ещё не реализованы. Открытые вопросы — в [плане модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Enterprise](docs/modules/enterprise.md) · [Authentication](docs/modules/authentication.md) · [AuthenticationFrontend](docs/modules/authentication-frontend.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Events](docs/modules/events.md) · [Дизайн и сообщения](docs/design/README.md) · [Будущие модули](docs/planned-modules.md).

Для нового диалога передать `AGENTS.md`, `PROJECT_CONTEXT.md`, ссылку на репозиторий и рабочую ветку; сверить актуальное состояние и профильные документы до изменения кода.
