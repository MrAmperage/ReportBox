# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила — [AGENTS.md](AGENTS.md).

## Состояние

- Проверенный `main`: `8d96a426a8ed1a9eb8bb7ac8da8d641e64ce9054`, CI [46883515933](https://github.com/MrAmperage/ReportBox/actions/runs/46883515933) успешен. Ранее подтверждены вход System и смена логина через CLI; остальные ручные сценарии не подтверждены.
- Ветка `JsonEngineSources` на `027205a440a2b588ea89664169dee630693a3646` содержит общий JsonEngineComponent и реестр источников вместо трёх прикладных страниц. CI ветки на момент проверки не запускался. Новый локальный комплект подготовлен поверх этого коммита, ещё не опубликован.
- Новый комплект: тип схемы `dictionary`, `DictionarySchema`, `DictionaryFormComponent`; UUID, имя, JSONB, даты; источник внутри JSON, несколько схем на источник, создание/удаление, LWW, без исходных схем, `code` записи, revision/reset/legacySource. Метаданные источников для серверной валидации сохранены отдельно от конфигурации. Связанные справочники по UUID, удаление используемых схем запрещено. Разовая конвертация старых схем сохраняет UUID и даты. См. [JsonEngine](docs/modules/json-engine.md).
- Динамическая конфигурация меню PostgreSQL, три типа пунктов `group/schema/component`; ComponentRegistry lazy-load; System-конструкторы остаются статическими. Полномочия источника и компонента обязательны. Старые пункты импортируются один раз по UUID существующих схем. См. [Workspace](docs/modules/workspace.md).
- 26/26 локальных pure-тестов Node прошли; строгая проверка типов чистых модулей с минимальными объявлениями внешних типов прошла. Go 1.27, зависимости, PostgreSQL и Angular production build локально недоступны; серверная конвертация, новые PG-тесты, сборка Angular и браузер не подтверждены. Не считать комплект готовым к production до CI и проверки на копии старой базы. Утверждённые дизайн-референсы не заменены.
- Production-конфигурация — [развёртывание](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap не перезаписывает существующую System. Для production `AUTH_COOKIE_SECURE=true`; секреты не сохранять. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. PR/CI нового комплекта, Go/PG и Angular build, проверка преобразования на копии БД, старт с пустой БД, System-конструкторы, все четыре справочника, связи по UUID, LWW, меню и SSE, ограничения доступа. Перед production backup; прежний бинарник не совместим с новой структурой схем.
2. После согласования — Transport, EGTS, Telemetry, Dispatching, обязательные интеграции. Не реализованы Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции. Открытые вопросы — [план модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Authentication](docs/modules/authentication.md) · [Enterprise](docs/modules/enterprise.md) · [Workspace](docs/modules/workspace.md) · [DataStore](docs/modules/data-store.md) · [EnterpriseFrontend](docs/modules/enterprise-frontend.md) · [JsonEngine](docs/modules/json-engine.md) · [Events](docs/modules/events.md) · [Дизайн](docs/design/README.md).

Для нового диалога передать AGENTS.md, PROJECT_CONTEXT.md, репозиторий и рабочую ветку; сверить исходники перед изменениями.
