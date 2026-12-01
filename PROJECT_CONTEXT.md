# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила и обязательные ограничения — в [AGENTS.md](AGENTS.md).

## Состояние

- В `main` (`35e77fc11aabcf5474614dbcce26daec9acea4bd`) находятся Core, Enterprise, Authentication, Events, AuthenticationFrontend и документация дизайна. Docker-сборка Angular/Go, публикация и SSH-деплой подтверждены [GitHub Actions 46587224048](https://github.com/MrAmperage/ReportBox/actions/runs/46587224048). Полные браузерные и интеграционные проверки не подтверждены.
- Текущая рабочая ветка `Infrastructure`, проверенный опубликованный коммит `40b58c741f4d3e9f729cc16bef66a9a0171d6672`. В ней опубликованы CI с Go/PostgreSQL и Node-тестами, деплой по digest, ограниченная очистка образов, безопасная диагностика БД, изоляция Angular-сессий, процедурный SVG-фон с дополнительной техникой и правила пользовательских сообщений. На момент проверки запусков CI этой ветки нет.
- Поверх `40b58c7` подготовлен локальный комплект оптимизации: тот же SVG как отдельный CSS-ресурс, immutable-кеш для хешированных файлов, пакетное чтение прав ролей, opt-in доверенные прокси, проверки неиспользуемого TS-кода, уменьшенный Docker build context и ревизия документации. Публикация и полный CI ещё не подтверждены. Локально прошли изолированные Go-тесты frontend/config/clientip и 11 Node-тестов; попиксельное сравнение SVG в отдельном рендерере не показало различий. Полный PostgreSQL-тест и Angular-сборка требуют CI с версиями проекта.
- Production-конфигурация и подтверждённые параметры сервера — в [развёртывании](docs/deployment.md#production). Серверный Compose не получен; не заменять его автоматически. `TRUSTED_PROXY_CIDRS` по умолчанию пуст и не меняет текущую модель доверия. См. [развёртывание](docs/deployment.md).

## Следующие задачи

1. Проверить и слить `Infrastructure`: PR в `main`, Go/PG и Node/Angular сборка; вручную проверить фон, вход, выход, восстановление сессии, смену аккаунта/прав и SSE. После merge проверить деплой по digest и health.
2. `EnterpriseFrontend`: UI предприятий, ролей и пользователей. Header, Sidebar и рабочие экраны ещё не утверждены; проектировать по [документации дизайна](docs/design/README.md). Прикладные кеши держать в области рабочей сессии, не в root.
3. Transport, EGTS, Telemetry, Dispatching; затем необходимые интеграции и отчёты. Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции ещё не реализованы. Открытые вопросы — в [плане модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Enterprise](docs/modules/enterprise.md) · [Authentication](docs/modules/authentication.md) · [AuthenticationFrontend](docs/modules/authentication-frontend.md) · [Events](docs/modules/events.md) · [Дизайн и сообщения](docs/design/README.md) · [Будущие модули](docs/planned-modules.md).

Для нового диалога передать `AGENTS.md`, `PROJECT_CONTEXT.md`, ссылку на репозиторий и рабочую ветку; сверить актуальное состояние и профильные документы до изменения кода.
