package cli

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
)

func TestParse(t *testing.T) {
	got, err := parse([]string{"change-login", "--login", "Mr.Amperage"})
	if err != nil || got.action != "change-login" || got.selector != "Mr.Amperage" {
		t.Fatal("invalid command parser")
	}
	if got, err := parse([]string{"reset-password"}); err != nil || got.action != "reset-password" {
		t.Fatal("reset command rejected")
	}
	for _, args := range [][]string{nil, {"reset-password", "secret"}, {"reset-password", "--password", "secret"}, {"change-login", "--login", ""}, {"unknown"}} {
		if _, err := parse(args); err == nil {
			t.Fatal("unexpected argument accepted")
		}
	}
}
func TestHelpDoesNotOpenDatabase(t *testing.T) {
	var out bytes.Buffer
	if code := RunAdmin(context.Background(), []string{"help"}, nil, &out); code != 0 || !strings.Contains(out.String(), "reset-password") {
		t.Fatal("help requires external resources")
	}
}
func TestSafeErrors(t *testing.T) {
	if got := message(authentication.ErrConflict, "change-login"); !strings.Contains(got, "уже используется") {
		t.Fatal("missing actionable conflict message")
	}
	if got := message(errors.New("postgres://secret:secret@host"), "reset-password"); strings.Contains(got, "secret") {
		t.Fatal("raw database error exposed")
	}
}
