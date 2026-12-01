# ReportBox — актуальный контекст проекта

Репозиторий https://github.com/MrAmperage/ReportBox. Основная ветка `main`. Постоянные правила и обязательные ограничения — в [AGENTS.md](AGENTS.md).

## Состояние

- В `main` (`a78623e199122f9f66044f263d6e6231c6bf5194`) находятся Core, Enterprise, Authentication, Events, AuthenticationFrontend, Infrastructure и актуальная документация дизайна. [GitHub Actions 46606574661](https://github.com/MrAmperage/ReportBox/actions/runs/46606574661): тесты, сборка, публикация и SSH-деплой успешны. Пользователь подтвердил вход в production под существующей System с логином `system`. Остальные ручные браузерные сценарии не подтверждены.
- Рабочая ветка `AdminCLI` создана от `a78623e`. В локальном комплекте: регистрозависимый вход, сохранение оригинального логина, глобальная уникальность с учётом регистра через существующий обычный уникальный индекс и локальные команды смены логина/сброса пароля System с атомарным отзывом сессий. Существующие записи не переписываются. Патч ещё не опубликован и не развёрнут. Полные Go/PG тесты требуют проектного Go 1.27 и PostgreSQL. Контракты — в [Authentication](docs/modules/authentication.md), команды — в [развёртывании](docs/deployment.md#административные-команды).
- Production-конфигурация — в [развёртывании](docs/deployment.md#production). Серверный Compose не получен; не заменять автоматически. Bootstrap-переменные не перезаписывают существующую System. Для production требуется `AUTH_COOKIE_SECURE=true`; реальные секреты не сохранять в документации. `TRUSTED_PROXY_CIDRS` по умолчанию пуст.

## Следующие задачи

1. Проверить и слить `AdminCLI`: PR в `main`, Go/PG и Node/Angular сборка. Проверить вход с точным регистром и ошибку при неверном, независимые аккаунты с разным регистром, запрет точного дубликата, смену логина, сброс пароля, отзыв сессий и SSE. После merge проверить деплой и health. Восстановление выполнять только осознанно на сервере.
2. `EnterpriseFrontend`: UI предприятий, ролей и пользователей. Header, Sidebar и рабочие экраны ещё не утверждены; проектировать по [документации дизайна](docs/design/README.md). Прикладные кеши держать в области рабочей сессии, не в root.
3. Transport, EGTS, Telemetry, Dispatching; затем необходимые интеграции и отчёты. Prometheus, jobs, EGTS listener, телеметрия и прикладные интеграции ещё не реализованы. Открытые вопросы — в [плане модулей](docs/planned-modules.md).

## Источники решений

[Архитектура](docs/architecture.md) · [Развёртывание](docs/deployment.md) · [Enterprise](docs/modules/enterprise.md) · [Authentication](docs/modules/authentication.md) · [AuthenticationFrontend](docs/modules/authentication-frontend.md) · [Events](docs/modules/events.md) · [Дизайн и сообщения](docs/design/README.md) · [Будущие модули](docs/planned-modules.md).

Для нового диалога передать `AGENTS.md`, `PROJECT_CONTEXT.md`, ссылку на репозиторий и рабочую ветку; сверить актуальное состояние и профильные документы до изменения кода.
