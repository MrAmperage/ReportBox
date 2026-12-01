# Enterprise

Модуль `backend/internal/modules/enterprise` владеет таблицей `enterprises`. Предприятие — независимая единица изоляции данных, без иерархии. Подразделения и режимы работы будут моделироваться отдельно. Authentication хранит ссылки на предприятия, но не управляет их таблицей.

## Модель

| Поле | Тип | Ограничение |
|---|---|---|
| ID | uuid.UUID | UUID v4, PK, генерируется приложением |
| Name | string | 1–200 символов, не уникально |
| Description | string | До 2000 символов, необязательно |
| Timezone | string | Явный IANA timezone или UTC, до 128 байт |
| IsActive | bool | При создании true |
| CreatedAt | time.Time | timestamptz, абсолютный момент времени |
| UpdatedAt | time.Time | timestamptz, абсолютный момент времени |
| DeletedAt | gorm.DeletedAt | nullable timestamptz, индекс |

Идентификатор неизменяем. Имя, описание и часовой пояс очищаются от крайних пробелов. Часовые пояса проверяются через time.LoadLocation; база tzdata встроена в Go, поэтому не зависит от системной установки tzdata. `Local` не допускается. Мягкое удаление предусмотрено полем, но операций удаления нет. Деактивация не удаляет данные и не является soft delete. Защищённый административный API Authentication атомарно отзывает сессии при деактивации; повторная активация не восстанавливает сессии.

## Внутренний API

`*enterprise.Service` предоставляется через Fx. Все операции принимают `context.Context`.

| Метод | Поведение |
|---|---|
| Create(ctx, Details) | Создаёт активное предприятие |
| GetByID(ctx, id) | Возвращает активное или неактивное предприятие |
| List(ctx, ListOptions) | Список, пагинация и фильтр активности |
| Update(ctx, id, Details) | Заменяет только имя, описание и timezone |
| Activate(ctx, id) | Устанавливает IsActive=true |
| Deactivate(ctx, id) | Устанавливает IsActive=false |

`ListOptions`: Limit по умолчанию 50, максимум 200; Offset >= 0; IsActive=nil — все нескрытые предприятия. Сортировка по created_at, id. Пустой результат — пустой срез. Soft-deleted строки исключаются GORM по умолчанию. Обновления используют UPDATE RETURNING, не upsert. Ошибки домена: `ErrInvalidInput`, `ErrNotFound` (проверка через errors.Is); ошибки БД возвращаются вызывающему коду.

## Интеграция и безопасность

Fx-модуль регистрирует GORM-модель в `db_models`, предоставляет закрытый репозиторий и сервис. Защищённый административный REST и полномочия описаны в [Authentication](authentication.md); внутренний API сам не является границей авторизации. `WithTransaction` позволяет оркестрировать создание предприятия/Administrator и деактивацию/отзыв сессий атомарно. Подробности: [Authentication](authentication.md). Не обходить этот API при изменении активности.

## Проверка

Тесты валидации и сервиса включены; тесты сервиса используют in-memory fake. Реальная PostgreSQL проверяется интеграционным тестом [Authentication](authentication.md#проверка). Общий запуск и проверка health — в [развёртывании](../deployment.md).
