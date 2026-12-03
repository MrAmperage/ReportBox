# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `9c72cd558fc601c609cf8f8160e69d38110b2628`, [CI 47078444848](https://github.com/MrAmperage/ReportBox/actions/runs/47078444848) успешен, 74/74 frontend-теста, Go/PG тесты, Angular build (1,05 МБ / 168,98 кБ расчётной передачи), deploy. Компактный Header, профиль и выравнивание иконки включены. Визуальная проверка последнего исправления не подтверждена.
- Рабочая ветка `CoreRefactoring`, коммит `fe26e7e8c400814dc67fee1dee572dd2d7cbb362`: первый комплект загружен, PR и CI ещё не обнаружены. Включает shared access lock для чтения, выборку схем по ссылкам меню, общий HTTP-слой, декомпозицию Authentication и профиля, повторно используемые элементы и логические операции, ревизию тестов. Следующий локальный комплект (на базе этого коммита, ещё не применён): декларативная регистрация источников/событий через Fx, оптимизация точечных обновлений DataStore, общие форматтеры учётных записей, тесты и канонические документы. Изолированные тесты каталога Go с `-race` и 69 доступных Node-тестов проходят; полная Go/PG/Angular сборка и интеграционные проверки не подтверждены.
- Реализованы организации, пользователи и роли, глобальный/tenant-контекст System, сессии и SSE, DataStore, Schemas/JsonEngine, динамическое меню. Источник `users` также поддерживает связанный контекст `scope: "organization"`; `administrators` — ключ связи, не самостоятельный источник. Пользователь не заполняет схемы и меню до окончания исправлений. Контракты — в документах ниже.
- Production Compose и настройка Caddy не получены. Не заменять их автоматически. Не сохранять секреты. См. [развёртывание](docs/deployment.md#production).

## Следующие задачи

1. Применить второй комплект, открыть PR в `main`, выполнить полный CI без deployment. Проверить shared access lock, регистрацию политик и права SSE, устаревшие схемы меню, DataStore и Angular-интерфейс, сценарии смены организации, черновиков, ошибок загрузки и фактическое HTTP-сжатие proxy.
2. После успешного CI отдельно оценить восстановление сеанса при временной недоступности сети (не сохранять неподтверждённый доступ), нагрузку DataStore/HTTP/PostgreSQL/SSE, метрики, дальнейшее сокращение документации и форматирование. Не считать эти задачи выполненными; не менять внешний вид и SVG.
3. После проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы метрики Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. [План модулей](docs/planned-modules.md).

## Контракты

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Authentication frontend](docs/modules/authentication-frontend.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
