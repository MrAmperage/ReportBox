# Events и SSE

## Назначение

Общая шина `backend/internal/platform/events` не зависит от Authentication, HTTP и прикладных модулей. `backend/internal/platform/sse` подписывается на неё и доставляет только события, разрешённые для браузера. `frontend/src/app/services/events` — Angular root-сервис. Fx-модули `events.Module`, `sse.Module` подключены в `app.options`.

## Event Bus

`*events.Bus` предоставляется Fx. `Publish(kind, Scope, payload)` принимает типизированный DTO соответствующего модуля, сериализует его в JSON один раз и создаёт неизменяемое событие: ID (UUID v4 в строковом виде), Type, Scope (EnterpriseID, UserID — канонические UUID-строки, пустая строка означает отсутствие области), CreatedAt (UTC), Data (JSON-строка). Размер данных максимум 64 KiB. Тип события состоит из строчных сегментов через точку. Пустая область не означает публичную доставку.

```go
err := bus.Publish("transport.position.updated", events.Scope{
    EnterpriseID: enterpriseID.String(),
}, positionDTO)
```

Пример будущего внутреннего события; оно **не** доставляется в SSE без явной политики и проекции DTO. Публиковать после commit. Не использовать события для гарантированного исполнения бизнес-операций; при аварии процесса уведомление может быть потеряно. События разных конкурентных транзакций могут приходить не в порядке commit; не использовать порядок уведомлений как порядок записей в БД.

`Subscribe(buffer, filter)` возвращает подписку с `Events()`, `Done()`, `Close()`. Фильтр должен быть чистым, быстрым, не блокировать поток и не вызывать Bus повторно (выполняется под mutex). Закрытие, переполнение очереди или остановка шины закрывает Done; не дочитывать Events после Done. Канал Events намеренно не закрывается. Максимум 2048 подписок, буфер 1–256 сообщений. Публикация не ждёт потребителей, переполненный подписчик отключается. Ошибка публикации после commit логируется, не превращается в ложную ошибку бизнес-команды.

## Публичные события

SSE принимает только явно описанные в `policy.go` типы. Непредусмотренные типы запрещены. JSON проецируется в новый DTO `{ "id": "UUID" }` (для `enterprise.admin.changed` дополнительно `enterpriseId` из доверенной области шины), не передаётся исходная модель. Политика проверяет получателя UserID (если задан), область и разрешение. Глобальные события доставляются только System с нужным глобальным правом, tenant-события — только своему предприятию с нужным правом. Исключение для общей конфигурации UI: отдельные события схем tenant-справочников не имеют области организации, доставляются только tenant-пользователям с правом чтения конкретного источника и содержат исключительно UUID схемы. Наличие System не означает доступ к user/role/transport/telemetry событий предприятия.

| Тип | Scope | Permission | ID |
|---|---|---|---|
| jsonengine.schema.updated | global | jsonengine.manage | schema UUID |
| jsonengine.schema.organizations.updated | global | enterprise.read | schema UUID |
| jsonengine.schema.administrators.updated | global | enterprise.admin.manage | schema UUID |
| jsonengine.schema.users.updated | shared tenant schema | user.read | schema UUID |
| jsonengine.schema.roles.updated | shared tenant schema | role.read | schema UUID |
| enterprise.admin.changed | scoped global | enterprise.admin.manage | user + enterpriseId |
| enterprise.created | global | enterprise.read | enterprise |
| enterprise.updated | global | enterprise.read | enterprise |
| enterprise.activity.changed | global | enterprise.read | enterprise |
| user.created | tenant | user.read | user |
| user.updated | tenant | user.read | user |
| user.activity.changed | tenant | user.read | user |
| role.created | tenant | role.read | role |
| role.updated | tenant | role.read | role |
| role.deleted | tenant | role.read | role |
| auth.permissions.changed | tenant | role.read | role |

Событие `auth.permissions.changed` является уведомлением для редактора ролей. Пользователи изменённой роли переподключаются и загружают `/api/auth/me` заново; доставка уведомления им до отключения не гарантируется. System с `enterprise.admin.manage` получает отдельное `enterprise.admin.changed` с UUID пользователя и организации исключительно после успешного создания, редактирования или изменения активности Administrator через System; целевая встроенная роль подтверждена серверной проверкой внутри транзакции. Tenant-события пользователей/ролей System не получает. Tenant не получает специальное событие System. Для него scope EnterpriseID обязателен и берётся из envelope, не из payload. Адресное REST-обновление списков — в [DataStore](data-store.md#согласованность). Правила обновления и чтения схем — в [JsonEngine](json-engine.md#контракт); добавление нового источника требует явной политики читателей и регистрации имени SSE на frontend. События Enterprise публикуются оркестратором Authentication, чтобы создание встроенной роли и публикация были согласованы с общей транзакцией. Не публиковать события повторно внутри Enterprise.

## SSE endpoint

`GET /api/events`, same-origin, HttpOnly `reportbox_session`, без токенов в URL. При недействительной сессии 401, при временной ошибке 503, при превышении лимита 429. CORS отсутствует, cross-site Fetch Metadata запрещён. После регистрации подписки сервер отправляет `stream.ready` и `retry: 3000`. Формат события:

```text
id: 550e8400-e29b-41d4-a716-446655440000
event: enterprise.updated
data: {"id":"123e4567-e89b-12d3-a456-426614174000"}

```

Heartbeat — SSE-комментарий каждые 15 секунд. Буфер 128 сообщений, 512 стримов на процесс, 8 на пользователя, дедлайн каждой записи 5 секунд, проверка БД максимум 3 секунды. При переполнении, отмене, ошибке БД или записи поток закрывается. Перед `http.Server.Shutdown` HTTP модуль вызывает `BeforeShutdown` маршрутов, брокер отменяет стримы; Fx закрывает ресурсы дополнительно. Требования к proxy — в [развёртывании](../deployment.md#production): без буферизации, idle timeout больше heartbeat (`X-Accel-Buffering: no`, `Cache-Control: no-store`). Не ставить глобальный HTTP WriteTimeout для SSE.

### Авторизация во время стрима

`WatchRequest` считывает версию registry перед запросом БД и регистрирует наблюдателя только если она не изменилась. Это закрывает гонку между проверкой и регистрацией. После успешной транзакции изменения роли, учётной записи, отзыва сессии, смены/сброса пароля или деактивации закрывается независимый канал доступа для затронутых сессий. Handler проверяет канал перед записью и не дочитывает очередь после отмены. Уже начатую запись/байты, находящиеся в TCP или proxy, отозвать невозможно; дедлайн записи ограничивает время остановки. Резервная проверка каждые 15 с сравнивает сессию, пользователя, роль, предприятие и актуальные права; при несовпадении или ошибке завершает стрим (до 15 с плюс время проверки/записи при изменениях вне локального процесса). В одном процессе инвалидация вызывается сразу после commit и не зависит от очереди; между commit и сигналом остаётся небольшое окно. `StreamPrincipal` использует shared advisory lock PostgreSQL для согласования с существующими эксклюзивными auth-транзакциями и не обновляет активность на heartbeat. Одноразовая локальная AdminCLI отзывает сессии в общей БД, но не может закрыть in-memory канал работающего сервера. Для её изменений действует указанный выше интервал резервной проверки; обычные HTTP-запросы проверяют отзыв при следующей авторизации. При масштабировании сервера на несколько длительно работающих процессов понадобится отдельная межпроцессная инвалидация и общая шина.

## Angular EventService

```typescript
import { EventService } from './services/events/event.service';

// Инжектировать через Angular DI.
const subscription = events.Subscribe('enterprise.updated').subscribe(({ id }) => {
    // Перечитать объект или список по REST.
});
// AuthenticationService управляет соединением и ResetSession.
// Компонент отписывается при уничтожении:
subscription.unsubscribe();
```

Одна инстанция в root, один EventSource на вкладку, один DOM listener на тип при любом количестве RxJS-подписчиков. `ConnectionState$` — BehaviorSubject (disconnected/connecting/connected/reconnecting/unauthorized); `Ready$` — каждое подтверждение stream.ready, `Reconnected$` — повторное подключение, `ResyncRequired$` — некорректный JSON. EventSource сам повторяет обычные прерывания; при CLOSED проверяем `/api/auth/me`, прекращаем попытки на 401/403, иначе повторяем с backoff 3–30 с. Disconnect отменяет соединение, таймер и проверку, но сохраняет именованные подписки для обычного ручного переподключения. ResetSession закрывает соединение и дополнительно завершает все именованные подписки прежней области; ngOnDestroy завершает все subjects. Типы известных событий определены в event.types.ts. Для новых типов можно использовать `Subscribe<T>(name)`. Generic не является runtime-валидацией JSON. AuthenticationService вызывает Connect после подтверждённой сессии, ResetSession при инвалидации контекста доступа, обновляет /api/auth/me при Ready$ и unauthorized. Потребители создают подписки заново в новой области, отписываются при уничтожении и используют SessionInvalidated$ для глобальных потоков жизненного цикла. См. [границу контекста доступа](authentication-frontend.md#граница-контекста-доступа).

### Восстановление состояния

SSE без долговременного replay: Last-Event-ID не используется для восстановления. При первоначальном подключении и каждом Ready$ получить актуальное состояние REST, включая `/api/auth/me`. Сначала зарегистрировать обработчики изменений, затем подключить SSE и дождаться ready. Для ID-уведомлений во время REST-запроса отмечать данные dirty и повторять чтение до актуального снимка, объединяя уведомления (не применять устаревший snapshot поверх новых данных). При разрыве отметить состояние устаревшим. Если компонент подключился позже, проверить ConnectionState$ и сразу прочитать REST. Для высокочастотной телеметрии позже согласовать версии снимка/дельт и coalescing. SSE не гарантирует отсутствие пропущенных событий и не заменяет критичные очереди.

## Проверка

Общие команды — в [развёртывании](../deployment.md#проверки-сборки). Интеграционный тест Authentication проверяет публикацию после commit, отсутствие уведомления при запрещённой мутации, закрытие подписки при смене роли/деактивации предприятия. SSE-тесты проверяют проекцию, tenant/global/user фильтры и лимиты. Ручная проверка: войти с cookie jar, открыть `curl -N -b <cookie-jar> http://localhost:8080/api/events`, создать предприятие отдельным запросом System; ожидается stream.ready, enterprise.created, heartbeat. Cookie jar хранить локально и удалить после теста. Проверить другой tenant, отзыв сессии и остановку контейнера с открытым стримом. Статус проверок — в [контексте](../../PROJECT_CONTEXT.md).
