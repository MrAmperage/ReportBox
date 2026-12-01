package cli

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"os"
	"strings"
	"testing"
)

func TestReadLine(t *testing.T) {
	value, err := readLine(context.Background(), bufio.NewReader(strings.NewReader(" pass WORD  \n")))
	if err != nil || value != " pass WORD  " {
		t.Fatal("input whitespace or case changed")
	}
	_, err = readLine(context.Background(), bufio.NewReaderSize(strings.NewReader(strings.Repeat("x", 4097)+"\n"), 4096))
	if !errors.Is(err, errInput) {
		t.Fatal("unbounded input accepted")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := readLine(ctx, bufio.NewReader(strings.NewReader("ignored\n"))); !errors.Is(err, context.Canceled) {
		t.Fatal("canceled read accepted")
	}
}

func TestPasswordRejectsNonTTY(t *testing.T) {
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	defer w.Close()
	var out bytes.Buffer
	term := &terminal{in: r, out: &out, reader: bufio.NewReader(r)}
	if _, err := term.password(context.Background(), "secret prompt"); !errors.Is(err, errTerminal) {
		t.Fatal("non-TTY accepted")
	}
	if out.Len() != 0 {
		t.Fatal("printed password prompt without disabling echo")
	}
}
