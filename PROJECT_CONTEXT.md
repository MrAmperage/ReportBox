# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `9c72cd558fc601c609cf8f8160e69d38110b2628`, [CI 47078444848](https://github.com/MrAmperage/ReportBox/actions/runs/47078444848) успешен, 74/74 frontend-теста, Go/PG тесты, Angular build (1,05 МБ / 168,98 кБ расчётной передачи), deploy. Компактный Header, профиль и выравнивание иконки включены. Визуальная проверка последнего исправления не подтверждена.
- Ветка `CoreRefactoring` от этого коммита: локальный комплект (ещё не применён) разделяет административные операции Authentication, использует shared access lock для чтения, ограничивает выборку схем ссылками меню, объединяет HTTP-декодирование и JSON-ответы, выделяет профиль и смену пароля из Header, переиспользует состояния ошибок, операции над упорядоченными коллекциями и CSS редакторов; декомпозирует валидацию схем и объединяет дубли тестов. Локально пройдены 68 доступных Node-тестов и изолированные Go-тесты JSON HTTP-слоя. Полная компиляция, PostgreSQL и Angular с зависимостями требуют CI; визуальная эквивалентность требует браузерной проверки.
- Реализованы организации, пользователи и роли, глобальный/tenant-контекст System, сессии и SSE, DataStore, Schemas/JsonEngine, динамическое меню. Источник `users` также поддерживает связанный контекст `scope: "organization"`; `administrators` — ключ связи, не самостоятельный источник. Пользователь не заполняет схемы и меню до окончания исправлений. Контракты — в документах ниже.
- Production Compose и настройка Caddy не получены. Не заменять их автоматически. Не сохранять секреты. См. [развёртывание](docs/deployment.md#production).

## Следующие задачи

1. Проверить комплект `CoreRefactoring` в CI (включая Go/PG тесты разделяемой блокировки и устаревших схем меню); проверить фактический Angular-интерфейс и сценарии авторизации, переключения организаций, SSE, черновиков и ошибок загрузки. Проверить фактическое HTTP-сжатие на proxy.
2. После проверки комплекта оценить оставшиеся задачи: регистрация политик модулей через Fx, восстановление сеанса при временной недоступности сети, нагрузочные тесты DataStore и метрики, дальнейшее сокращение документальных повторов и унификация форматирования. Не считать эти изменения выполненными. Не менять согласованный внешний вид; не заменять SVG. Обновлять канонические документы без дублирования.
3. После проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы метрики Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. [План модулей](docs/planned-modules.md).

## Контракты

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Authentication frontend](docs/modules/authentication-frontend.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
