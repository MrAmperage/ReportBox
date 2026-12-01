# Развёртывание ReportBox

## Локальная разработка

Требуются Docker и Compose v2. В корне репозитория один раз создать `.env` из `.env.example`, задать собственные пароли и выполнить:

```sh
cp .env.example .env
# Отредактировать .env до первого запуска.
docker compose up --build -d
```

UI и API доступны на `http://localhost:8080` (если `HTTP_PORT` не изменён). Angular dev server: `cd frontend && npm ci && npm start`, адрес `http://localhost:4200`, API/SSE проксируются на 8080. Go 1.27 и Node 24 — версии инструментов проекта. `AUTH_COOKIE_SECURE=false` только для локального HTTP.

PostgreSQL создаёт начальную БД и роль по `POSTGRES_*` только при инициализации пустого тома. ReportBox выполняет AutoMigrate и создаёт System при отсутствии активной системной учётной записи, если задан `AUTH_BOOTSTRAP_PASSWORD`. После первого успешного входа убрать bootstrap-пароль из `.env` и пересоздать только контейнер приложения. Изменение bootstrap-пароля не сбрасывает пароль System. Смена `POSTGRES_PASSWORD` не меняет существующую роль БД. Не хранить реальные `.env`, DSN и секреты в Git.

```sh
docker compose ps -a
docker compose logs --tail=100 reportbox
docker compose logs --tail=50 postgres
curl -fsS http://localhost:8080/health/live
curl -fsS http://localhost:8080/health/ready
```

`docker compose down` сохраняет том; не использовать `down -v` для рабочей БД. При SQLSTATE `28P01` сверить пароль в `.env` с существующей ролью PostgreSQL; если локальный вход разрешён, сменить через `docker compose exec postgres psql -U reportbox -d reportbox` и `\password reportbox`, затем пересоздать контейнер ReportBox. Имена пользователя и БД адаптировать к конфигурации. Не публиковать пароль в командах, логах или скриншотах. При ошибке DNS проверить имя `postgres`, при `3D000` — имя БД, при отказе TCP — состояние PostgreSQL и сетевую доступность. Backend выводит только безопасную классификацию ошибки/SQLSTATE, не исходную строку ошибки подключения или DSN.

## Production

Один Docker-образ `mramperage/reportbox`, архитектура `linux/amd64`; Go обслуживает UI, REST и SSE внутри контейнера на 8080, PostgreSQL 17 — отдельный сервис. По успешным логам GitHub Actions от 2026-12-01 на сервере используется `/opt/reportbox`, контейнер `reportbox`, локальная публикация `127.0.0.1:7613 -> 8080`, контейнер `reportbox-postgres` без публичного порта БД. Серверный Compose хранится на сервере отдельно от локального `compose.yaml`. Его полный состав не проверен. Не копировать локальный Compose поверх production автоматически.

Для нового production-развёртывания настраивать TLS через внешний reverse proxy, `AUTH_COOKIE_SECURE=true`, передачу исходного Host, поддержку SSE без буферизации и достаточный таймаут. Не публиковать порты PostgreSQL и EGTS (последний до реализации). Сохранять отдельный том БД, резервные копии и ограниченный доступ к `.env`. Выделенный SSH-пользователь деплоя должен иметь только необходимый доступ к каталогу и Docker; доступ к Docker фактически даёт высокие системные привилегии. Не включать секреты в образ.

## GitHub Actions

Workflow: [`.github/workflows/docker.yaml`](../.github/workflows/docker.yaml).

- PR в main: Go unit-тесты и интеграционный тест Authentication с отдельным временным PostgreSQL 17, затем Docker-сборка (включает Node-тесты границы сессии и Angular build), без публикации или SSH.
- Push/ручной запуск для main: те же тесты, публикация `latest` и SHA коммита, затем SSH-деплой по digest, возвращённому шагом сборки. Тег SHA полезен для поиска версии; digest идентифицирует содержимое независимо от изменения тегов. Actions привязаны к полным SHA.
- Тестовый PostgreSQL имеет одноразовые CI-учётные данные, не получает production-секреты. `AUTH_TEST_DATABASE_URL` включает имеющийся интеграционный тест. Для локального запуска интеграционного теста использовать только отдельную тестовую БД. Не подключать его к production.
- Deploy работает последовательно в группе main; PR не получает секретов публикации/SSH. Ветка main должна быть защищена; рекомендовать обязательные проверки перед merge (настройки защиты ветки не проверены).

GitHub Secrets:

| Имя | Назначение |
|---|---|
| `DOCKERHUB_USERNAME` | Пользователь публикации |
| `DOCKERHUB_TOKEN` | Токен публикации в Docker Hub |
| `DEPLOY_HOST` | SSH-адрес production |
| `DEPLOY_USER` | SSH-пользователь |
| `DEPLOY_SSH_KEY` | Приватный ключ деплоя |
| `DEPLOY_KNOWN_HOSTS` | Проверенный ключ сервера для StrictHostKeyChecking |

Workflow не меняет серверный Compose и `.env`. Предусловие: `docker compose config --images reportbox` в `/opt/reportbox` должен содержать `mramperage/reportbox:latest` (или имя без тега). При приватном Docker Hub репозитории сервер должен иметь доступ на чтение. В ходе деплоя скачивается `mramperage/reportbox@sha256:…`, локальному образу назначается тег `mramperage/reportbox:latest` и запускается `docker compose up -d --no-deps --no-build --pull never --wait --wait-timeout 120 reportbox`. Затем ID образа работающего контейнера сравнивается с ID скачанного digest и проверяется `http://127.0.0.1:7613/health/ready`. PostgreSQL не пересоздаётся.

Только после успешной проверки выполняется `docker image prune -a -f --filter 'label=org.opencontainers.image.source=https://github.com/MrAmperage/ReportBox' --filter 'until=168h'`. Это удаляет неиспользуемые **помеченные** образы, созданные более недели назад, а не все образы хоста; `until` относится ко времени создания, не последнего использования. Старые образы без метки останутся; очистка их вручную только после проверки. Тома не затрагиваются. Теги Docker Hub эта команда не удаляет.

## Проверка и восстановление

При сбое workflow сначала проверить job и шаг в [GitHub Actions](https://github.com/MrAmperage/ReportBox/actions), затем состояние контейнеров и логи на сервере:

```sh
cd /opt/reportbox
docker compose ps -a
docker compose logs --tail=100 reportbox
docker compose logs --tail=50 postgres
curl -fsS http://127.0.0.1:7613/health/ready
```

Автоматический rollback не реализован: при ошибке health или проверки ID workflow завершится с ошибкой, но новый контейнер может остаться остановленным/неработоспособным. До релиза AutoMigrate может менять схему; откат образа сам по себе не откатывает БД. Перед несовместимым обновлением нужна проверенная резервная копия. Не удалять том и не откатывать БД автоматически.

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

## Подтверждённое состояние и проверка изменений

До ветки Infrastructure три запуска workflow на main завершились успешно, включая [run 46587224048](https://github.com/MrAmperage/ReportBox/actions/runs/46587224048) для `35e77fc`: Angular/Go Docker build, публикация, SSH, healthy ReportBox/PostgreSQL. Обновлённый workflow в локальном кандидате Infrastructure ещё не запускался на GitHub Actions; после публикации проверить тесты, деплой по digest и фильтр очистки. Утверждение о production-настройках ограничено репозиторием и логами; доступ к серверному Compose не получен.
