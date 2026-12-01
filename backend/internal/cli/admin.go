package cli

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
)

const usage = `Администрирование ReportBox (доступ только с сервера).

  reportbox admin change-login [--login ТЕКУЩИЙ_ЛОГИН]
  reportbox admin reset-password [--login ТЕКУЩИЙ_ЛОГИН]

Введите новые данные интерактивно. Если активных System несколько,
укажите точный текущий логин через --login. Пароль не передаётся аргументом.
`

var errUsage = errors.New("invalid admin command")

type command struct{ action, selector string }

func parse(args []string) (command, error) {
	if len(args) == 1 && (args[0] == "help" || args[0] == "--help" || args[0] == "-h") {
		return command{action: "help"}, nil
	}
	if len(args) != 1 && len(args) != 3 {
		return command{}, errUsage
	}
	c := command{action: args[0]}
	if c.action != "change-login" && c.action != "reset-password" {
		return command{}, errUsage
	}
	if len(args) == 3 {
		if args[1] != "--login" || strings.TrimSpace(args[2]) == "" {
			return command{}, errUsage
		}
		c.selector = args[2]
	}
	return c, nil
}

// RunAdmin opens the existing database directly. It does not initialize Fx,
// run AutoMigrate/bootstrap, start HTTP/SSE or start a cleanup worker.
func RunAdmin(ctx context.Context, args []string, in *os.File, out io.Writer) int {
	c, err := parse(args)
	if err != nil {
		fmt.Fprint(out, usage)
		return 2
	}
	if c.action == "help" {
		fmt.Fprint(out, usage)
		return 0
	}
	t := &terminal{in: in, out: out, reader: bufio.NewReaderSize(in, 4096)}
	if _, err := t.settings(); err != nil {
		fmt.Fprintln(out, "Нужен интерактивный терминал. Запустите docker compose exec без -T.")
		return 1
	}
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(out, "Не удалось прочитать настройки ReportBox. Проверьте конфигурацию контейнера.")
		return 1
	}
	db, err := database.Open(cfg.Database)
	if err != nil {
		fmt.Fprintln(out, "Не удалось подключиться к базе данных. Проверьте настройки и состояние PostgreSQL.")
		return 1
	}
	defer db.SQL.Close()
	check, cancel := context.WithTimeout(ctx, 10*time.Second)
	err = db.Ping(check)
	var target authentication.SystemAccount
	if err == nil {
		target, err = authentication.FindSystemAccount(check, db.ORM, c.selector)
	}
	cancel()
	if err != nil {
		fmt.Fprintln(out, message(err, "change-login"))
		return 1
	}
	fmt.Fprintf(out, "Системная учётная запись: %q\n", target.Login)
	var value string
	if c.action == "change-login" {
		value, err = t.prompt(ctx, "Новый логин: ")
	} else {
		value, err = t.password(ctx, "Новый пароль: ")
		if err == nil {
			var confirmation string
			confirmation, err = t.password(ctx, "Повторите новый пароль: ")
			if err == nil && value != confirmation {
				fmt.Fprintln(out, "Пароли не совпадают. Изменения не внесены.")
				return 1
			}
		}
	}
	if err != nil {
		fmt.Fprintln(out, message(err, c.action))
		return 1
	}
	answer, err := t.prompt(ctx, "Все действующие сеансы этой учётной записи будут завершены. Продолжить? [y/N]: ")
	if err != nil {
		fmt.Fprintln(out, message(err, c.action))
		return 1
	}
	if !strings.EqualFold(strings.TrimSpace(answer), "y") {
		fmt.Fprintln(out, "Отменено. Изменения не внесены.")
		return 0
	}
	// Allow time for Argon2id and lock contention but never block indefinitely.
	operation, stop := context.WithTimeout(ctx, 30*time.Second)
	defer stop()
	if c.action == "change-login" {
		err = authentication.ChangeSystemLogin(operation, db.ORM, target, value)
	} else {
		err = authentication.ResetSystemPassword(operation, db.ORM, target, value)
	}
	if err != nil {
		fmt.Fprintln(out, message(err, c.action))
		return 1
	}
	if c.action == "change-login" {
		fmt.Fprintf(out, "Логин изменён на %q. Войдите снова.\n", strings.TrimSpace(value))
	} else {
		fmt.Fprintln(out, "Пароль изменён. Войдите снова.")
	}
	return 0
}

// Never emit raw DB/driver errors, passwords, hashes or DSNs in CLI output.
func message(err error, action string) string {
	switch {
	case errors.Is(err, authentication.ErrMultipleSystemAccounts):
		return "Найдено несколько системных учётных записей. Укажите точный текущий логин через --login."
	case errors.Is(err, authentication.ErrNotFound):
		return "Активная системная учётная запись не найдена. Проверьте логин и регистр букв."
	case errors.Is(err, authentication.ErrSystemAccountChanged):
		return "Учётная запись изменилась во время операции. Запустите команду снова."
	case errors.Is(err, authentication.ErrUnchangedLogin):
		return "Новый логин совпадает с текущим. Изменения не внесены."
	case errors.Is(err, authentication.ErrConflict):
		return "Этот логин уже используется. Выберите другой."
	case errors.Is(err, authentication.ErrPasswordTooShort):
		return "Пароль слишком короткий. Введите не менее 4 символов."
	case errors.Is(err, authentication.ErrPasswordTooLong):
		return "Пароль слишком длинный. Проверьте введённый пароль."
	case errors.Is(err, authentication.ErrPasswordInvalid):
		return "Пароль содержит недопустимые символы. Введите другой пароль."
	case errors.Is(err, authentication.ErrInvalid):
		if action == "change-login" {
			return "Введите логин от 3 до 100 символов: латинские буквы, цифры, точка, дефис, подчёркивание или @."
		}
		return "Пароль не подходит. Введите не менее 4 символов и проверьте длину пароля."
	case errors.Is(err, errTerminal):
		return "Не удалось настроить терминал. Закройте его и откройте новый, затем повторите команду."
	case errors.Is(err, errInput):
		return "Не удалось прочитать введённые данные. Повторите команду."
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return "Операция прервана. Если изменение уже отправлено, проверьте, какие данные действуют, прежде чем повторять команду."
	default:
		return "Не удалось подтвердить выполнение операции. Проверьте подключение к базе данных и текущие данные учётной записи."
	}
}
