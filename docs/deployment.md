# Развёртывание ReportBox

## Локальная разработка

Быстрый запуск — в [README.md](../README.md). Для разработки также требуются Go 1.27 и Node 24. Angular dev server: `cd frontend && npm ci && npm start`, адрес `http://localhost:4200`, API/SSE проксируются на 8080 с исходным Host. Backend вне Compose читает окружение процесса, не `.env`; `POSTGRES_HOST` по умолчанию `localhost`. При пустом `FRONTEND_DIR` статика отключена. Для доступа к локальной БД вне Compose можно использовать локальный override с loopback-портом.

## Конфигурация

| Переменная | По умолчанию в Compose | Назначение |
|---|---|---|
| `POSTGRES_HOST` | `postgres` | Адрес БД (имя сервиса в Compose) |
| `POSTGRES_PORT` | `5432` | Порт подключения к БД |
| `POSTGRES_DB` | `reportbox` | Имя БД |
| `POSTGRES_USER` | `reportbox` | Пользователь БД |
| `POSTGRES_PASSWORD` | Обязательна | Пароль БД, задаётся один раз |
| `POSTGRES_SSLMODE` | `disable` | Режим TLS |
| `HTTP_PORT` | `8080` | Опубликованный HTTP-порт |
| `LOG_LEVEL` | `info` | Уровень логов |
| `AUTH_BOOTSTRAP_LOGIN` | `system` | Логин начальной System |
| `AUTH_BOOTSTRAP_PASSWORD` | Обязателен при первом запуске | Уникальный пароль System, от 4 символов до 1024 байт (рекомендуется длинный случайный пароль) |
| `AUTH_COOKIE_SECURE` | `false` (локально) | Для HTTPS установить `true` |
| `TRUSTED_PROXY_CIDRS` | Пусто | Доверенные адреса прокси, только после проверки сетевой схемы |

Go формирует DSN из параметров с URL-кодированием; `DATABASE_URL` не используется. Для паролей с `$`/`#` используйте корректное quoting в `.env` (например, одинарные кавычки). `POSTGRES_PORT` задаёт порт назначения, не меняет внутренний порт PostgreSQL 5432. `disable` предназначен для локальной разработки; для внешней БД предпочтителен `verify-full` и доверенный CA. Не публиковать реальные `.env`, DSN и секреты.

PostgreSQL создаёт начальные БД/роль только при инициализации пустого тома; изменение `POSTGRES_PASSWORD`, `POSTGRES_USER`, `POSTGRES_DB` не меняет существующую БД. ReportBox выполняет AutoMigrate и создаёт System при отсутствии активной системной учётной записи, если задан `AUTH_BOOTSTRAP_PASSWORD`. После первого входа убрать пароль из `.env` и выполнить `docker compose up -d --force-recreate reportbox`; переменная не сбрасывает существующий пароль. Для генерации случайного пароля можно использовать `openssl rand -hex 24`.

## Административные команды

После развёртывания версии с AdminCLI в каталоге production Compose (`/opt/reportbox`) можно восстановить доступ к существующей активной System без удаления БД:

```sh
cd /opt/reportbox
docker compose exec reportbox /app/reportbox admin change-login
docker compose exec reportbox /app/reportbox admin reset-password
```

Команды показывают текущий логин, спрашивают новое значение и подтверждение `y`; пароль вводится дважды, без эха, не в аргументах или `.env`. Если активных System несколько, выбрать явно, например `docker compose exec reportbox /app/reportbox admin reset-password --login Mr.Amperage`. Регистр селектора и нового логина важен. Различающиеся регистром логины разрешены; точные дубликаты запрещены. Правила — в [Authentication](modules/authentication.md#модель-данных). Для help: `docker compose exec reportbox /app/reportbox admin help`. Требуется интерактивный TTY (не использовать `-T` или перенаправление stdin); `stty` входит в Debian coreutils runtime-образа. При аварийном завершении с отключённым эхом восстановить терминал командой `stty sane` или открыть новый.

CLI использует настройки PostgreSQL контейнера, не запускает HTTP/Fx и не мигрирует схему. Не требуется останавливать приложение, пересоздавать БД или менять серверный Compose. Доступ к docker exec приравнен к привилегированному серверному доступу. Изменения подтверждаются только после commit; при потере связи проверить действующий логин/пароль, не повторять операцию вслепую. Активные сессии изменённой System отзываются, необходимо войти заново. Изменение bootstrap-переменных не меняет существующую запись. После успешного восстановления удалить `AUTH_BOOTSTRAP_PASSWORD` из `.env`, при необходимости пересоздать контейнер; PostgreSQL пароль меняется отдельно.

## Локальная диагностика

```sh
docker compose ps -a
docker compose logs --tail=100 reportbox
docker compose logs --tail=50 postgres
curl -fsS http://localhost:8080/health/live
curl -fsS http://localhost:8080/health/ready
```

`docker compose down` сохраняет том; `down -v` удаляет данные PostgreSQL. Использовать удаление тома только для одноразовой тестовой БД после осознанного решения. При SQLSTATE `28P01` сверить пароль в `.env` с существующей ролью PostgreSQL; если локальный вход разрешён, сменить через `docker compose exec postgres psql -U reportbox -d reportbox` и `\password reportbox`, затем пересоздать контейнер ReportBox. Имена пользователя и БД адаптировать к конфигурации. Не публиковать пароль в командах, логах или скриншотах. При ошибке DNS проверить имя `postgres`, при `3D000` — имя БД, при отказе TCP — состояние PostgreSQL и сетевую доступность. Backend выводит только безопасную классификацию ошибки/SQLSTATE, не исходную строку ошибки подключения или DSN.

## Production

Один Docker-образ `mramperage/reportbox`, архитектура `linux/amd64`; Go обслуживает UI, REST и SSE внутри контейнера на 8080, PostgreSQL 17 — отдельный сервис. По успешным логам GitHub Actions от 2026-12-01 на сервере используется `/opt/reportbox`, контейнер `reportbox`, локальная публикация `127.0.0.1:7613 -> 8080`, контейнер `reportbox-postgres` без публичного порта БД. Серверный Compose хранится на сервере отдельно от локального `compose.yaml`. Его полный состав не проверен. Не копировать локальный Compose поверх production автоматически.

Для нового production-развёртывания настраивать TLS через внешний reverse proxy, `AUTH_COOKIE_SECURE=true`, передачу исходного Host, поддержку SSE без буферизации и достаточный таймаут. Не публиковать порты PostgreSQL и EGTS (последний до реализации). Сохранять отдельный том БД, резервные копии и ограниченный доступ к `.env`. Выделенный SSH-пользователь деплоя должен иметь только необходимый доступ к каталогу и Docker; доступ к Docker фактически даёт высокие системные привилегии. Не включать секреты в образ.

## Доверенные reverse proxy

`TRUSTED_PROXY_CIDRS` — список точных IPv4/IPv6 CIDR через запятую (например, `10.20.30.4/32,2001:db8::1/128`; это иллюстрация, не адреса production). По умолчанию пуст: заголовки клиента игнорируются, лимит входа и запись IP сессии используют адрес TCP peer. `/0`, IPv4-mapped IPv6 CIDR и неверные значения запрещены при старте. Включать только после проверки реальной схемы соединения, адресов peer и конфигурации внешнего proxy.

- Входной proxy обязан удалить недоверенный `X-Forwarded-For` от внешнего клиента и сформировать достоверный заголовок; доверенные промежуточные proxy должны дописывать адрес фактического предыдущего узла. Backend проходит цепочку справа налево до первого недоверенного адреса. Повреждённая/слишком длинная цепочка или отсутствие клиентского узла дают TCP peer. `X-Real-IP` и `Forwarded` не используются.
- Доверять только конкретным узлам, не всему Docker subnet без необходимости. Если Docker NAT делает разные прямые подключения неотличимыми от proxy, сначала исключить прямой доступ к backend; иначе клиент сможет подделать заголовок. За proxy с отключённым доверием лимит по IP может быть общим, поэтому нужна дополнительная защита на периметре.
- Локальный Compose передаёт переменную. Для production после проверки явно добавить её в **серверный** Compose/environment и пересоздать только приложение. Текущий автодеплой не меняет это окружение; включение доверия не обязательно для работы обновления. Проверить реальный IP сессии и невозможность подмены прямым запросом. Фактический адрес proxy не подтверждён.

## Проверки сборки

Из корня репозитория:

```sh
(cd backend && go test -mod=readonly -race ./...)
(cd frontend && npm ci && node --test tests/*.test.mjs && npm run build)
docker compose up --build -d
```

При изменении зависимостей выполнить `sh scripts/bootstrap.sh` и сохранить обновлённые lock-файлы. Интеграционные тесты Authentication и Schemas включаются `AUTH_TEST_DATABASE_URL` только для отдельной тестовой PostgreSQL с правом CREATE SCHEMA; детали — в [Authentication](modules/authentication.md#проверка) и [Schemas](modules/schemas.md#проверки). Проверки UI и SSE — в профильных документах.

### Бюджет frontend и проверка сжатия

Production build контролирует начальные JS/CSS-бандлы в `frontend/angular.json`: предупреждение 1,2 МБ, ошибка 1,5 МБ (проверенный исходный initial total — 1,04 МБ в CI `a408286a`). `resource-budget.test.mjs` отдельно проверяет неизменяемый SVG фона: до 3,6 млн байт исходного файла и до 1 млн байт при gzip. Это регрессионные ограничения, не цели ухудшения изображения; `deck.gl` и SVG не удалять для формального уменьшения размера. Фактический размер передачи зависит от HTTP proxy.

Для проверки внешнего proxy взять URL крупного хешированного CSS или SVG из вкладки Network на развёрнутом приложении. Подставить реальный URL в переменную `ASSET_URL` и сравнить ответы GET (не HEAD):

```sh
curl -fsS -H 'Accept-Encoding: identity' -D - -o /dev/null -w '\nDownloaded: %{size_download} bytes\n' "$ASSET_URL"
curl -fsS -H 'Accept-Encoding: gzip' -D - -o /dev/null -w '\nDownloaded: %{size_download} bytes\n' "$ASSET_URL"
```

Для второго ответа ожидаются `Content-Encoding: gzip`, корректный `Vary: Accept-Encoding` и уменьшение размера передачи; сравнивать успешные ответы одного ресурса. Если внешний Caddy не сжимает ресурсы, проверить действующую конфигурацию `encode gzip`/`encode zstd gzip` и отсутствие буферизации SSE. Не менять production-конфигурацию или правила forward proxy автоматически. Проверка реальных HTTP-заголовков остаётся отдельной операцией на развёрнутом сервере.

## GitHub Actions

Workflow: [`.github/workflows/docker.yaml`](../.github/workflows/docker.yaml).

- PR в main: Go unit-тесты и интеграционные тесты Authentication и Schemas с отдельным временным PostgreSQL 17, затем Docker-сборка (включает Node-тесты и Angular build), без публикации или SSH.
- Push/ручной запуск для main: те же тесты, публикация `latest` и SHA коммита, затем SSH-деплой по digest, возвращённому шагом сборки. Тег SHA полезен для поиска версии; digest идентифицирует содержимое независимо от изменения тегов. Actions привязаны к полным SHA.
- Тестовый PostgreSQL имеет одноразовые CI-учётные данные, не получает production-секреты. `AUTH_TEST_DATABASE_URL` включает PostgreSQL-интеграционные тесты. Для локального запуска этих тестов использовать только отдельную тестовую БД. Не подключать его к production.
- Deploy работает последовательно в группе main; PR не получает секретов публикации/SSH. Ветка main должна быть защищена; рекомендовать обязательные проверки перед merge (настройки защиты ветки не проверены).

GitHub Secrets:

| Имя | Назначение |
|---|---|
| `DOCKERHUB_USERNAME` | Пользователь публикации |
| `DOCKERHUB_TOKEN` | Токен публикации в Docker Hub |
| `DEPLOY_HOST` | SSH-адрес production |
| `DEPLOY_USER` | SSH-пользователь |
| `DEPLOY_SSH_KEY` | Приватный ключ штатного ограниченного CI-доступа модуля Amperage Manager |
| `DEPLOY_KNOWN_HOSTS` | Проверенный ключ сервера для StrictHostKeyChecking |

Workflow передаёт три digest (индекса, манифеста платформы и конфигурации образа) штатному SSH-обработчику ReportBox, установленному Amperage Manager. Ключ `DEPLOY_SSH_KEY` должен использовать ограниченную команду из `authorized_keys`; обычный SSH-ключ не подходит: удалённый shell получает только сообщение об ошибке и завершение с ненулевым кодом. Контракт проверяется тестом `python3 scripts/test-deploy-workflow.py` без подключения к VPS.

Единственная реализация развёртывания находится в модуле ReportBox: `/opt/reportbox/scripts/deploy.sh` вызывает `deploy-implementation.sh`. Обработчик загружает точный образ по digest, сохраняет предыдущий образ, запускает только приложение и проверяет его digest и JSON readiness `{"status":"ready"}` на `127.0.0.1:7613/health/ready`. Серверные Compose и `.env` не меняются; PostgreSQL и health-agent не пересоздаются. Если Docker Hub закрыт, серверу нужен доступ на чтение.

После успешной проверки общий SDK оставляет текущий образ и один предыдущий, удаляя только более старые подконтрольные резервные теги. Сторонние образы, тома, build cache и теги Docker Hub не затрагиваются. Если проверка не проходит, обработчик пытается восстановить прежний образ; при неподтверждённом откате резервный образ остаётся. Обновляй модуль через Manager, а не изменяй отдельно установленный deployment script.

## Проверка и восстановление

При сбое workflow сначала проверить job и шаг в [GitHub Actions](https://github.com/MrAmperage/ReportBox/actions), затем состояние контейнеров и логи на сервере:

```sh
cd /opt/reportbox
docker compose ps -a
docker compose logs --tail=100 reportbox
docker compose logs --tail=50 postgres
curl -fsS http://127.0.0.1:7613/health/ready
```

При неудачной проверке образа или readiness штатный SSH-обработчик пытается восстановить прежний образ и проверяет готовность приложения. Workflow завершится с ошибкой и сообщением о результате отката; если откат не подтверждён, требуется диагностика. AutoMigrate может менять схему: откат образа сам по себе не откатывает БД. Перед несовместимым обновлением нужна проверенная резервная копия. Не удаляй том и не откатывай БД автоматически.

При подтверждённой совместимости схемы можно вручную развернуть ранее опубликованный SHA (лучше известный digest). Выполнять на сервере, не параллельно с CI-деплоем. Пример с тегом подтверждённого коммита:

```sh
cd /opt/reportbox
# Подставить полный SHA известной рабочей версии, а не буквальное значение.
image=mramperage/reportbox:COMMIT_SHA
docker pull "$image"
expected_id=$(docker image inspect --format '{{.Id}}' "$image")
docker image tag "$image" mramperage/reportbox:latest
docker compose up -d --no-deps --no-build --pull never --wait --wait-timeout 120 reportbox
test "$(docker inspect --format '{{.Image}}' "$(docker compose ps -q reportbox)")" = "$expected_id"
curl -fsS http://127.0.0.1:7613/health/ready
```

Ручной откат не меняет Git, Docker Hub `latest` или будущие автоматические деплои. Исправить main отдельно. Проверять UI, вход и прикладные сценарии дополнительно: health не является полным браузерным тестом.

## Статус

Подтверждённые запуски и непроверенные изменения — в [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md). После обновления workflow проверь CI, соответствие digest работающему образу и подтверждённое сохранение предыдущего образа. Фактический серверный Compose проверяется на VPS отдельно.
