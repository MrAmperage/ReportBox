# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Последний успешно завершивший CI/CD `main`: `9f1e907f38be3433f53b888f3620dcdabee9fd0a`, CI [47075634353](https://github.com/MrAmperage/ReportBox/actions/runs/47075634353) успешен. Ошибка `TestScopeAndGrants` исправлена. Полные браузерные сценарии и фактическое HTTP-сжатие на proxy не подтверждены.
- В `main` реализован один источник `users` для пользователей своей организации и связанных администраторов выбранной организации. Выбор контекста в конструкторе; `scope: "organization"` только для второго варианта. Общий REST `/api/enterprises/{id}/users` и доменная авторизация неизменны; схемы и SSE читателей разделены по контексту. Отдельная регистрация удалена; ключ связи `administrators` обозначает вложенный справочник на источнике `users`. Пользователь подтвердил, что до завершения доработок схемы и меню не заполняет; перенос конфигурации и поддержка промежуточных форматов не требуются.
- Backend-модуль [Schemas](docs/modules/schemas.md): `schemas`, UUID/name/JSONB/даты, `/api/schemas`, `schema.manage`, `schema.changed` и отдельные читательские события. Backend проверяет доступ и ссылки, не структуру интерфейса. Старые конфигурации не импортируются и не удаляются, актуальные записи сохраняются. JsonEngine исключительно frontend, тип `dictionary`, один рендерер; [контракт](docs/modules/json-engine.md).
- Динамическое меню `group/schema/component`; allowlist компонентов на сервере и frontend, System-конструкторы статические, пустое меню инициализируется без импорта схем. Маршрут конструктора `schema-designer`. [Workspace](docs/modules/workspace.md).
- OrganizationContext включён в текущий `main`: профиль без dropdown, выбор и сохранение организации System, собственный пароль и выход в профиле. Два nullable UUID в Authentication: последний выбор учётной записи и контекст текущей сессии. В tenant-области действуют права Administrator выбранной организации без глобальных прав; личность System сохраняется. REST и SSE привязаны к ожидаемому контексту, workspace и DataStore пересоздаются. [Контракт](docs/modules/authentication.md#рабочий-контекст-организации).
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

- Рефакторинг frontend включён в `main`: отдельные HTML/CSS, глобальные переменные и общие правила в `styles/`, устаревший `management.css` удалён, SVG сохранён. [Организация CSS](docs/design/design-system.md#организация-css). Компактный Header включён в `main`: под логином только текущая организация или «Системная область», роль остаётся в профиле. Нажатие по-прежнему открывает профиль без dropdown. [Компоновка](docs/design/layouts.md#header-sidebar-workspace). Компактный профиль включён в `main` и развёрнут: ширина 408 px, три секции, текстовая кнопка выхода и строка смены пароля. По результату просмотра исправлено вертикальное выравнивание иконки роли (локальный комплект поверх `9f1e907f`, без изменений авторизации или Header). [Компоновка профиля](docs/design/layouts.md#профиль). Для исправления выравнивания требуется повторная сборка и проверка фактического Angular-интерфейса.

## Следующие задачи

1. Применить исправление выравнивания иконки роли, выполнить CI; проверить desktop/mobile, длинные названия организаций, профиль, сохранение и новый вход, F5, два независимых сеанса и вкладки одной cookie, переход между организациями, возврат к системной области, деактивацию, пароль/выход, отказ чужим и устаревшим запросам, очистку хранилищ, меню и SSE, защиту черновиков. Проверить также компактное и развёрнутое меню, списки, формы, конструкторы, страницу входа и сжатие proxy.
2. После успешных проверок — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [Schemas](docs/modules/schemas.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
