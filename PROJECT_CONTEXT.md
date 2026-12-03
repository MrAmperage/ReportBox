# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `9c72cd558fc601c609cf8f8160e69d38110b2628`, [CI 47078444848](https://github.com/MrAmperage/ReportBox/actions/runs/47078444848) успешен, 74/74 frontend-теста, Go/PG тесты, Angular build (1,05 МБ / 168,98 кБ расчётной передачи), deploy. Компактный Header, профиль и выравнивание иконки включены. Визуальная проверка последнего исправления не подтверждена.
- Рабочая ветка `CoreRefactoring`, коммит `ba5f751ae1ff95f65b895176e9a9fa53a5f4c6ba`: оба комплекта загружены, CI/PR пока не обнаружены. Shared access lock, общий HTTP-слой, декомпозиция Authentication и профиля, выборка схем меню по UUID, регистрация политик через Fx, оптимизация точечных обновлений DataStore, общие форматтеры. Третий локальный комплект поверх этого коммита: единые проверки UUID и имён публичных событий, безопасная автоматическая перепроверка сессии после восстановления сети, тематическая организация тестов и актуализация документации. В изолированной среде прошли 72 доступных Node-теста, синтаксическая проверка 9 изменённых TS-файлов, строгая типизация общих валидаторов и чистых функций контекста, тесты каталога и JSON HTTP-слоя Go с `-race`. Полная сборка и интеграционные тесты для ветки ещё не подтверждены.
- Реализованы организации, пользователи и роли, глобальный/tenant-контекст System, сессии и SSE, DataStore, Schemas/JsonEngine, динамическое меню. Источник `users` также поддерживает связанный контекст `scope: "organization"`; `administrators` — ключ связи, не самостоятельный источник. Пользователь не заполняет схемы и меню до окончания исправлений. Контракты — в документах ниже.
- Production Compose и настройка Caddy не получены. Не заменять их автоматически. Не сохранять секреты. См. [развёртывание](docs/deployment.md#production).

## Следующие задачи

1. Применить третий комплект, открыть PR в `main` (или запустить Docker workflow вручную для рабочей ветки), выполнить полный CI без deployment. Проверить shared access lock, регистрацию политик и права SSE, устаревшие схемы меню, DataStore и Angular-интерфейс, сценарии смены организации, черновиков, ошибок загрузки и фактическое HTTP-сжатие proxy.
2. После успешного CI отдельно проверить автоматическое восстановление сессии при потере сети, спроектировать безопасное сохранение черновиков без неподтверждённого доступа, проверить нагрузку DataStore/HTTP/PostgreSQL/SSE, метрики, дальнейшее сокращение документации и форматирование. Не считать эти задачи выполненными; не менять внешний вид и SVG.
3. После проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы метрики Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. [План модулей](docs/planned-modules.md).

## Контракты

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Authentication frontend](docs/modules/authentication-frontend.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
