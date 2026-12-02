# Events и SSE

## Шина событий

`platform/events` — внутренняя in-memory шина без внешнего брокера. `events.Module` регистрирует общую шину через Fx, `sse.Module` — защищённый HTTP-адаптер. Доставка best effort, без гарантии повторного воспроизведения. Публиковать события после commit; сбой публикации не отменяет завершённую транзакцию. Для критичных исходящих операций в будущем использовать durable jobs.

Событие содержит тип, UUID, `Scope{EnterpriseID, UserID}`, JSON payload. Ограничения: payload до 64 KiB, до 2048 подписчиков, буфер подписки 1–256. Публикация не ожидает потребителя; переполненная подписка отключается. Фильтр подписки должен быть чистым, без блокирующего I/O.

## Публичные события

`platform/sse/policy.go` задаёт явный allowlist и правила получателей. Глобальные события получают только System-сессии с нужным правом; события прикладных сущностей организации — только соответствующая организация с нужным правом, при наличии UserID также проверяется пользователь. Payload проецируется в `{id: UUID}`, исключение `enterprise.admin.changed` содержит также `enterpriseId`. Произвольный JSON шины в браузер не передаётся.

| Событие | Получатель / право |
|---|---|
| `enterprise.created`, `enterprise.updated`, `enterprise.activity.changed` | System, `enterprise.read` |
| `enterprise.admin.changed` | System, `enterprise.admin.manage`, валидный UUID организации |
| `user.created`, `user.updated`, `user.activity.changed` | Организация, `user.read` |
| `role.created`, `role.updated`, `role.deleted`, `auth.permissions.changed` | Организация, `role.read` |
| `jsonengine.schema.updated` | System, `jsonengine.manage` |
| `jsonengine.schema.organizations.updated` | System, `enterprise.read` |
| `jsonengine.schema.administrators.updated` | System, `enterprise.admin.manage` |
| `jsonengine.schema.users.updated` | Все tenant-сессии с `user.read` |
| `jsonengine.schema.roles.updated` | Все tenant-сессии с `role.read` |
| `navigation.changed` | Все действующие System и tenant-сессии, только пустой scope |

Схемы общие, не привязаны к организации; schema-specific событие с пустым scope не раскрывает данные организации. Изменения имени, JSON, создание и удаление схемы сигнализируются UUID схемы. Новый источник требует явной политики событий. `navigation.changed` содержит только фиксированный UUID конфигурации `00000000-0000-0000-0000-000000000001` независимо от payload; получатель перечитывает доступное ему меню через REST. Конфигурация и полномочия не передаются в этом событии. Схемы и пункты меню описаны в [JsonEngine](json-engine.md) и [Workspace](workspace.md).

## SSE endpoint

`GET /api/events`, тот же origin, авторизация через HttpOnly cookie. Ошибки 401/503/429. После регистрации отправляется `stream.ready` и retry 3000 ms. Heartbeat каждые 15 s, буфер 128 событий, до 512 соединений на процесс и 8 на пользователя, запись с deadline 5 s, проверка авторизации с timeout 3 s. Повторная авторизация каждые 15 s. Истечение сессии, смена прав/роли, деактивация или отзыв сессии закрывают соединение. Реестр доступа согласуется с авторизационными транзакциями; изменения через CLI другого процесса обнаруживаются также периодической проверкой. При shutdown закрываются SSE-подписки до HTTP shutdown.

## Frontend

`EventService` поддерживает один EventSource на вкладку, именованные подписки, повторное подключение (backoff 3–30 s), проверку авторизации и `Ready$`/`Reconnected$`/`ResyncRequired$`. Смена security scope отменяет связанные подписки. DataStore получает уведомление как сигнал перечитать REST, не как новое состояние записи. На `stream.ready` и переподключении выполнить resync: история событий не воспроизводится. Динамическое меню перечитывается целиком. Подробности аренды и lifecycle — [DataStore](data-store.md).

## Проверки

SSE policy и broker tests: tenant isolation, обязательные права, ограниченный scope, projection, лимиты, отмена. Интеграционные тесты прикладных модулей проверяют публикацию после успешной записи. Ручная проверка: две сессии, изменение схемы и меню, отзыв полномочия, F5 и разрыв SSE; после восстановления сверить данные с REST.
