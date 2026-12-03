# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `dc7cc467061d8d4720530d38e0c7bcf240edc688`, CI [47047387336](https://github.com/MrAmperage/ReportBox/actions/runs/47047387336) успешен: 61/61 frontend-тестов, 3 HTTP/DI-сценария DataStore, Angular production build, Go/PG тесты, публикация и deploy. Начальный бандл 1,04 МБ, бюджет соблюдён. Полные браузерные сценарии и фактическое HTTP-сжатие на proxy не подтверждены.
- Текущий локальный комплект от этого main: один источник `users` для пользователей своей организации и связанных администраторов выбранной организации. Выбор контекста в конструкторе; `scope: "organization"` только для второго варианта. Общий REST `/api/enterprises/{id}/users` и доменная авторизация неизменны; схемы и SSE читателей разделены по контексту. Отдельная регистрация удаляется; ключ связи `administrators` обозначает вложенный справочник на источнике `users`. Пользователь подтвердил, что до завершения доработок схемы и меню не заполняет; перенос конфигурации и поддержка промежуточных форматов не требуются.
- Backend-модуль [Schemas](docs/modules/schemas.md): `schemas`, UUID/name/JSONB/даты, `/api/schemas`, `schema.manage`, `schema.changed` и отдельные читательские события. Backend проверяет доступ и ссылки, не структуру интерфейса. Старые конфигурации не импортируются и не удаляются, актуальные записи сохраняются. JsonEngine исключительно frontend, тип `dictionary`, один рендерер; [контракт](docs/modules/json-engine.md).
- Динамическое меню `group/schema/component`; allowlist компонентов на сервере и frontend, System-конструкторы статические, пустое меню инициализируется без импорта схем. Маршрут конструктора `schema-designer`. [Workspace](docs/modules/workspace.md).
- Для нового комплекта прошли 40 доступных чистых Node-тестов, включая новые тесты двух контекстов, и строгая проверка типов чистых модулей с фактическим контрактом DataStoreSource. Добавлены Go-проверки документа, REST-прав, меню и событий. Полный репозиторий и npm/Go-зависимости недоступны: новая Angular-сборка, PostgreSQL, HTTP/DI и браузерные сценарии требуют CI/ручной проверки. Код на GitHub не изменён.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Применить комплект единого источника на ветке от подтверждённого main, выполнить PR/CI. Проверить две области пользователей, вложенный список, формы, SSE, меню и права, затем ручную защиту черновиков и сжатие proxy.
2. После успешных проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
