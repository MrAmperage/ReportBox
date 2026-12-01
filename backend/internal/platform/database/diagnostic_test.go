package database

import (
	"context"
	"errors"
	"fmt"
	"net"
	"syscall"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

func TestDiagnosticDoesNotExposeSecrets(t *testing.T) {
	for _, tc := range []struct {
		err  error
		want string
	}{
		{&pgconn.PgError{Code: "28P01", Message: "secret", Detail: "secret"}, "password authentication failed (SQLSTATE 28P01)"},
		{&pgconn.PgError{Code: "3D000", Message: "secret"}, "database does not exist (SQLSTATE 3D000)"},
		{&pgconn.PgError{Code: "42P01", Message: "secret"}, "PostgreSQL error (SQLSTATE 42P01)"},
		{&pgconn.PgError{Code: "secret", Message: "secret"}, "PostgreSQL error"},
		{&net.DNSError{Name: "secret", Err: "secret"}, "DNS resolution failed"},
		{syscall.ECONNREFUSED, "connection refused"},
		{context.DeadlineExceeded, "connection deadline exceeded"},
		{errors.New("postgres://user:secret@host/database"), "unclassified error; check PostgreSQL logs and connection settings"},
	} {
		if got := diagnostic(fmt.Errorf("postgres://user:secret@host: %w", tc.err)); got != tc.want {
			t.Errorf("unexpected diagnostic %q; want %q", got, tc.want)
		}
	}
}
