# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Подтверждённый `main`: `99765b814964fc2fb29c5e5a858d96fc772d2934`, CI [47052063531](https://github.com/MrAmperage/ReportBox/actions/runs/47052063531) успешен: 63/63 frontend-теста, Angular production build, Go/PG тесты, публикация и deploy. Начальный бандл 1,04 МБ, бюджет соблюдён. Полные браузерные сценарии и фактическое HTTP-сжатие на proxy не подтверждены.
- В `main` реализован один источник `users` для пользователей своей организации и связанных администраторов выбранной организации. Выбор контекста в конструкторе; `scope: "organization"` только для второго варианта. Общий REST `/api/enterprises/{id}/users` и доменная авторизация неизменны; схемы и SSE читателей разделены по контексту. Отдельная регистрация удалена; ключ связи `administrators` обозначает вложенный справочник на источнике `users`. Пользователь подтвердил, что до завершения доработок схемы и меню не заполняет; перенос конфигурации и поддержка промежуточных форматов не требуются.
- Backend-модуль [Schemas](docs/modules/schemas.md): `schemas`, UUID/name/JSONB/даты, `/api/schemas`, `schema.manage`, `schema.changed` и отдельные читательские события. Backend проверяет доступ и ссылки, не структуру интерфейса. Старые конфигурации не импортируются и не удаляются, актуальные записи сохраняются. JsonEngine исключительно frontend, тип `dictionary`, один рендерер; [контракт](docs/modules/json-engine.md).
- Динамическое меню `group/schema/component`; allowlist компонентов на сервере и frontend, System-конструкторы статические, пустое меню инициализируется без импорта схем. Маршрут конструктора `schema-designer`. [Workspace](docs/modules/workspace.md).
- Экспериментальная ветка `OrganizationContext` создана от `main` на `2c37ed4fc5c7c1a50ff961ff4a12834d7dc81c87` (исправление Sidebar). Локальный комплект: профиль без dropdown, выбор и сохранение организации System, собственный пароль и выход в профиле. Два nullable UUID в Authentication: последний выбор учётной записи и контекст текущей сессии. В tenant-области действуют права Administrator выбранной организации без глобальных прав; личность System сохраняется. REST и SSE привязаны к ожидаемому контексту, workspace и DataStore пересоздаются. [Контракт](docs/modules/authentication.md#рабочий-контекст-организации).
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

- Локальная проверка комплекта OrganizationContext: 49/49 чистых Node-тестов (navigation, menu, session-scope, json-engine-sources, json-engine, refactoring); синтаксис/транспиляция 12 изменённых TS-файлов без ошибок, Go-файлы отформатированы. Полная сборка Angular, Go-компиляция, PostgreSQL и реальный браузер не выполнены в локальном окружении; интеграционные сценарии добавлены, требуется CI ветки.

## Следующие задачи

1. Применить комплект в `OrganizationContext`, выполнить Go/PG тесты и Angular production build; изменения не развёртывать в production до проверки. Проверить профиль, сохранение и новый вход, F5, два независимых сеанса и вкладки одной cookie, переход между организациями, возврат к системной области, деактивацию, пароль/выход, отказ чужим и устаревшим запросам, очистку хранилищ, меню и SSE, защиту черновиков. Проверить также компактное и развёрнутое меню и сжатие proxy.
2. После успешных проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
