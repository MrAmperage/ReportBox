# Authentication

Backend-модуль `backend/internal/modules/authentication`. Отвечает за пользователей, роли, разрешения, серверные сессии и защищённые операции управления предприятиями. Enterprise по-прежнему владеет предприятиями. Страница входа и минимальная защищённая оболочка реализованы в Angular; административный UI пока отсутствует.

## Модель данных

Все идентификаторы UUID v4, временные отметки timestamptz. Таблицы регистрируются в `db_models`; AutoMigrate выполняется раньше bootstrap и HTTP.

| Таблица | Поля |
|---|---|
| `auth_users` | ID, EnterpriseID (nullable), RoleID, Login, PasswordHash, FirstName, LastName, MiddleName, IsActive, CreatedAt, UpdatedAt, DeletedAt |
| `auth_roles` | ID, EnterpriseID (nullable), Name, NameKey, Description, Kind, IsSystem, CreatedAt, UpdatedAt |
| `auth_permissions` | ID, Code, Name, Global |
| `auth_role_permissions` | RoleID + PermissionID (составной PK) |
| `auth_sessions` | ID, UserID, TokenHash, IPAddress, UserAgent, CreatedAt, LastActivityAt, ExpiresAt, RevokedAt |

Один пользователь — одна роль и одно предприятие, кроме System. FK обеспечивают существование связанных сущностей; соответствие предприятия роли и пользователя проверяет сервис при назначении и аутентификации. Глобально уникальный логин нормализуется к нижнему регистру: 3–100 ASCII символов `a-z0-9._-@`. Имена ролей сравниваются по lowercase в пределах предприятия. Встроенные роли определяются Kind, а не названием; System глобальная и единственная, Administrator единственная для своего предприятия. Частичные уникальные индексы и CHECK закрепляют область встроенных ролей. Пользователи деактивируются, API удаления отсутствует; назначенную роль удалить нельзя.

## Полномочия

System (EnterpriseID=nil): `enterprise.read/create/update/activate/deactivate`, `enterprise.admin.manage`. Может создавать предприятия, управлять их активностью и создавать/изменять/деактивировать учётные записи Administrator. Не получает доступ к произвольным пользователям, ролям или телеметрии предприятия. Управление администраторскими учётками — доверенная глобальная операция.

Administrator: `user.read/create/update/deactivate`, `user.password.reset`, `role.read/create/update/delete`, `role.permissions.manage`. Может создавать обычные роли и пользователей только своего предприятия. Не может назначать Administrator/System, редактировать встроенные роли или администраторские учётки. Дополнительные полномочия модулей назначаются встроенным ролям только явно в каталоге.

Custom: набор разрешений из каталога, только tenant scope. Для изменения полномочий нужно `role.permissions.manage` и соответствующее разрешение операции. При делегировании все выдаваемые права должны уже принадлежать инициатору; изменение/удаление роли или управление пользователем с недоступными инициатору правами запрещено. Самому себе роль/пароль через административный API менять нельзя; изменить свой пароль можно через отдельный endpoint. Встроенные роли неизменяемы через API. `PUT` заменяет набор прав роли полностью. Список разрешений для редактора содержит только доступные инициатору tenant permissions.

Модули объявляют `authentication.Definition` через Fx group `auth_permissions` (при срезе использовать flatten). `Global` определяет область, `DefaultAdministrator`/`DefaultSystem` — явное назначение встроенной роли. Дубли и несовместимые определения блокируют запуск. Каталог синхронизируется при запуске; отсутствующие в коде права не авторизуют, их назначения пользовательским ролям удаляются. System не автоматически получает новые глобальные права.

## Пароли, сессии и CSRF

Argon2id (64 MiB, t=3, p=1, случайная соль), минимальная длина 4 символа Unicode, максимум 1024 байта UTF-8. Правило одинаково для всех ролей, включая System; для привилегированных учётных записей рекомендуется длинный случайный пароль. Некорректный UTF-8 и NUL запрещены. Два одновременных вычисления хешей в процессе, лимит входа 10 попыток на логин и 30 на IP за минуту, ограниченная in-memory таблица. IP берётся из TCP RemoteAddr, заголовки прокси не доверяются; за reverse proxy лимит по IP может быть общим, дополнительно нужна защита на периметре. Ошибки входа не раскрывают существование аккаунта. MFA и восстановление паролей без администратора пока отсутствуют.

Случайный 256-битный токен хранится только в HttpOnly cookie `reportbox_session`, в БД SHA-256. Cookie SameSite=Strict, Path=/, без Domain; Secure обязателен в production. Срок сессии фиксирован 24 часа. Вход принимает необязательный `rememberMe`: `true` или отсутствующее поле сохраняет cookie до истечения 24 часов (совместимость с прежним API), `false` выдаёт cookie без Max-Age/Expires (сессионную cookie браузера). Серверная сессия в обоих случаях истекает через 24 часа, восстановление браузерной сессии зависит от браузера. Активность обновляется не чаще минуты. Сервер проверяет актуальные роль, разрешения, активность пользователя и предприятия при каждом запросе. Изменение/сброс пароля и редактирование учётной записи отзывает её сессии. Деактивация предприятия атомарно отзывает сессии его пользователей; реактивация не восстанавливает их. Истёкшие/отозванные более 30 дней назад сессии удаляются при старте и ежечасно. SSE использует эту же cookie. `WatchRequest` регистрирует адресную инвалидацию по сессии, пользователю, роли или предприятию; `StreamPrincipal` выполняет резервную проверку с shared advisory lock без обновления активности. Сигнал закрытия отправляется после commit и не зависит от заполненности очереди событий. См. [Events](events.md).

Для POST/PUT/PATCH/DELETE обязателен заголовок `X-ReportBox-CSRF: 1`; при наличии Origin он должен совпадать с host и схемой приложения (HTTP при AUTH_COOKIE_SECURE=false, HTTPS при true). Cross-site Fetch Metadata отклоняется. CORS не включён. JSON-вход ограничен 64 KiB, неизвестные поля запрещены. Внешний HTTPS proxy должен сохранять исходный Host; не доверять клиентским Forwarded/X-Forwarded заголовкам без явной политики. Установка `AUTH_COOKIE_SECURE=false` только для локального HTTP. Angular добавляет заголовок через CsrfInterceptor только к изменяющим same-origin API-запросам; токен в JS не доступен.

## Инициализация

Перед первым запуском задать `AUTH_BOOTSTRAP_PASSWORD` в .env, `AUTH_BOOTSTRAP_LOGIN=system` (можно изменить до первого запуска). Если нет активной System и пароль не указан, запуск завершается ошибкой. Повторный запуск не перезаписывает существующий пароль. После успешной инициализации удалить пароль из .env и пересоздать контейнер без него: `docker compose up -d --force-recreate reportbox`. Не публиковать .env. При потере доступа активной System потребуется отдельная административная процедура восстановления (не реализована). System/Administrator и каталог проверяются при запуске; для существующих предприятий создаётся отсутствующая встроенная роль Administrator.

## REST API

Все маршруты ниже same-origin; все, кроме входа, требуют действительную сессию (logout идемпотентен для отсутствующей/недействительной сессии). HTTP 400 invalid_input, 401 unauthorized, 403 forbidden, 404 not_found, 409 conflict, 429 rate_limited; остальные ошибки 500 без раскрытия SQL/секретов. Все идентификаторы UUID, JSON camelCase. Списки по `limit` (50 по умолчанию, максимум 200), `offset` (0). Список сессий максимум 200 активных сессий. Сессии и хеши паролей не возвращаются в открытом виде.

| Метод | Маршрут | Тело / результат |
|---|---|---|
| POST | `/api/auth/login` | login, password, rememberMe (optional boolean) → principal + cookie |
| POST | `/api/auth/logout` | без тела, 204 |
| GET | `/api/auth/me` | user, role, permissions, sessionId |
| GET | `/api/auth/sessions` | собственные активные сессии |
| DELETE | `/api/auth/sessions/{id}` | отзыв собственной сессии |
| POST | `/api/auth/change-password` | oldPassword, newPassword; отзыв всех сессий |
| GET | `/api/enterprises` | System, фильтр isActive (optional) |
| POST | `/api/enterprises` | System: name, description, timezone |
| GET/PUT | `/api/enterprises/{enterpriseId}` | System: данные / name, description, timezone |
| PATCH | `/api/enterprises/{enterpriseId}/activity` | System: isActive |
| GET | `/api/enterprises/{enterpriseId}/permissions` | разрешённые для делегирования права |
| GET/POST | `/api/enterprises/{enterpriseId}/roles` | список / name, description, permissions (массив кодов) |
| PUT/DELETE | `/api/enterprises/{enterpriseId}/roles/{id}` | обновление / удаление custom роли |
| GET/POST | `/api/enterprises/{enterpriseId}/users` | список / login, password, firstName, lastName, middleName, roleId |
| PUT | `/api/enterprises/{enterpriseId}/users/{id}` | login, firstName, lastName, middleName, roleId |
| PATCH | `/api/enterprises/{enterpriseId}/users/{id}/activity` | isActive |
| POST | `/api/enterprises/{enterpriseId}/users/{id}/password` | password |

При создании/обновлении администратора через System `roleId` можно не передавать (System может назначить только встроенного Administrator целевого предприятия). System видит в списке users только Administrator. Для обычного пользователя roleId обязателен. Назначение роли другого предприятия невозможно. Неактивному предприятию нельзя добавить нового пользователя до активации.

## Внутренний API и транзакции

`*authentication.Service` доступен через Fx. `Authenticate` возвращает Principal; `Require` — middleware для аутентификации, `PrincipalFromContext`, `Has` и `AllowsEnterprise` — проверки полномочий. Наличие сессии не заменяет проверку конкретного разрешения и идентификатора ресурса. `CSRF` обязателен для будущих cookie-auth mutations. Операции Authentication повторно авторизуются внутри транзакции PostgreSQL с advisory lock; это простое и консервативное решение первой версии (включая чтение), впоследствии заменить более гранулярным при измеренной нагрузке. Хеширование вне блокировки. `enterprise.Service.WithTransaction` передаёт общий tx между модулями; Authentication не пишет таблицу enterprises напрямую. Создание предприятия и роли, деактивация и отзыв сессий атомарны. Все дальнейшие операции изменения активности предприятия должны проходить через этот оркестрирующий API либо обеспечить те же инварианты. Модель не предусматривает изменение EnterpriseID существующего пользователя. Не добавлять новые административные обходные пути.

## Проверка

`cd backend && go mod tidy && go test ./...` (Go 1.27). Тесты паролей, токенов, валидации, scope, CSRF, cookie, rate limiting, Fx dependency graph. PostgreSQL lifecycle-тест запускается явно с `AUTH_TEST_DATABASE_URL` на отдельной тестовой БД с правом CREATE SCHEMA, создаёт случайную схему и удаляет только её. Запускать: `AUTH_TEST_DATABASE_URL='postgres://.../test?sslmode=disable' go test ./internal/modules/authentication -run TestPostgresLifecycle -v`. Проверяет создание двух предприятий, назначение Administrator, создание обычной роли/пользователя, запрет cross-tenant и глобальных разрешений, запрет удаления назначенной роли, отзыв сессий. Не использовать production БД. Полный тестовый прогон и Docker-сборка пока не выполнены в среде подготовки; доступный тест limiter прошёл на Go 1.23.2. До слияния проверить AutoMigrate, bootstrap, HTTP и интеграционный тест на Go 1.27/PostgreSQL.


## Публикация событий

Authentication зависит от общего `*events.Bus`; в Fx-тестах, собирающих Authentication отдельно, подключать `events.Module`. Успешные операции управления предприятиями, ролями и пользователями публикуют уведомления с ID после фиксации транзакции. При отзыве сессии, смене/сбросе пароля, редактировании пользователя, деактивации пользователя/предприятия и изменении роли закрываются соответствующие SSE-стримы. Не обходить оркестрирующий API при изменении состояния. Внутренние объекты и секреты не передаются браузеру. Синхронизация каталога происходит при запуске до открытия HTTP. БД и политика длины паролей не меняются.
