package cli

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
)

var errTerminal = errors.New("interactive terminal unavailable")
var errInput = errors.New("invalid terminal input")

type terminal struct {
	in     *os.File
	out    io.Writer
	reader *bufio.Reader
}

// stty is part of the Debian coreutils in the runtime image. A real TTY is
// mandatory; do not accept secrets in arguments, environment or piped input.
func (t *terminal) settings() (string, error) {
	cmd := exec.Command("stty", "-g")
	cmd.Stdin = t.in
	raw, err := cmd.Output()
	if err != nil || len(raw) == 0 {
		return "", errTerminal
	}
	return strings.TrimSpace(string(raw)), nil
}
func (t *terminal) set(args ...string) error {
	cmd := exec.Command("stty", args...)
	cmd.Stdin = t.in
	if err := cmd.Run(); err != nil {
		return errTerminal
	}
	return nil
}

type lineResult struct {
	value string
	err   error
}

func readLine(ctx context.Context, reader *bufio.Reader) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	// The CLI is short-lived. A canceled terminal read may remain blocked
	// until the process exits, but cannot execute a database operation.
	result := make(chan lineResult, 1)
	go func() {
		raw, err := reader.ReadSlice('\n')
		if err != nil {
			result <- lineResult{err: errInput}
			return
		}
		result <- lineResult{value: strings.TrimSuffix(string(raw), "\n")}
	}()
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case r := <-result:
		if err := ctx.Err(); err != nil {
			return "", err
		}
		return r.value, r.err
	}
}

func (t *terminal) prompt(ctx context.Context, label string) (string, error) {
	if _, err := fmt.Fprint(t.out, label); err != nil {
		return "", errInput
	}
	return readLine(ctx, t.reader)
}

func (t *terminal) password(ctx context.Context, label string) (value string, err error) {
	original, err := t.settings()
	if err != nil {
		return "", err
	}
	// Restore exact terminal settings, including when SIGINT/SIGTERM cancels
	// readLine. Never fall back to visible password input.
	defer func() {
		if restoreErr := t.set(original); restoreErr != nil {
			value, err = "", errTerminal
		}
		fmt.Fprintln(t.out)
	}()
	if err = t.set("-echo", "-echonl"); err != nil {
		return "", err
	}
	return t.prompt(ctx, label)
}
