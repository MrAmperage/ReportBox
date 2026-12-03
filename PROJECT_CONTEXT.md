# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `a408286a3ee71e4b1b5b2692fded7a1c057b69b1`, CI [46949312614](https://github.com/MrAmperage/ReportBox/actions/runs/46949312614) успешен, включая 51 frontend-тест, Angular production build и Go/PG тесты. Развёртывание подтверждено пользователем. Ранее подтверждены вход System и смена логина через CLI; полные браузерные сценарии не подтверждены.
- Рабочая ветка `Refactoring` создана от этого коммита. Текущий локальный комплект: перенос предметных источников и демонстрационных данных в их frontend-модули, DI-композиция реестра, переиспользование collator, единые проверки учётных данных и подписи полномочий, защита черновиков, очистка неиспользуемого кода, регрессионные и HTTP/DI-тесты, бюджет сборки. REST/SSE и база данных не меняются. SVG и deck.gl сохранены.
- Backend-модуль [Schemas](docs/modules/schemas.md): `schemas`, UUID/name/JSONB/даты, `/api/schemas`, `schema.manage`, `schema.changed` и отдельные читательские события. Backend проверяет доступ и ссылки, не структуру интерфейса. Старые конфигурации не импортируются и не удаляются, актуальные записи сохраняются. JsonEngine исключительно frontend, тип `dictionary`, один рендерер; [контракт](docs/modules/json-engine.md).
- Динамическое меню `group/schema/component`; allowlist компонентов на сервере и frontend, System-конструкторы статические, пустое меню инициализируется без импорта схем. Маршрут конструктора `schema-designer`. [Workspace](docs/modules/workspace.md).
- Для локального комплекта рефакторинга прошли 38 доступных чистых Node-тестов и строгая проверка типов чистого графа с извлечённым контрактом DataStoreSource. Сортировка 5000 строк сохранила порядок (медианы пяти замеров 371 и 15 мс). Полный репозиторий и npm-зависимости недоступны в локальной среде: Angular build, новые интеграционные HTTP/DI-тесты, ресурсный бюджет, Router/browser-сценарии и production gzip не проверены. CI нового комплекта требуется; старый CI подтверждает только main.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Применить комплект в `Refactoring`, выполнить PR/CI (включая новые тесты HTTP/DI и контроль ресурсов). В браузере проверить защиту черновиков при смене маршрута/отмене/выходе/F5 и отзыве прав, все четыре справочника, связи по UUID, конструкторы, меню и SSE; проверить фактическое HTTP-сжатие на proxy.
2. После успешных проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
