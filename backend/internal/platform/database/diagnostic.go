package database

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net"
	"syscall"

	"github.com/jackc/pgx/v5/pgconn"
)

// diagnostic returns only fixed descriptions and validated SQLSTATE codes.
// Never format the original connection error: it can contain a DSN or secrets.
func diagnostic(err error) string {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "28P01":
			return "password authentication failed (SQLSTATE 28P01)"
		case "28000":
			return "authorization rejected (SQLSTATE 28000)"
		case "3D000":
			return "database does not exist (SQLSTATE 3D000)"
		case "53300":
			return "too many connections (SQLSTATE 53300)"
		case "57P03":
			return "database not ready (SQLSTATE 57P03)"
		default:
			if validSQLState(pg.Code) {
				return "PostgreSQL error (SQLSTATE " + pg.Code + ")"
			}
			return "PostgreSQL error"
		}
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "connection deadline exceeded"
	}
	if errors.Is(err, context.Canceled) {
		return "connection canceled"
	}
	var dns *net.DNSError
	if errors.As(err, &dns) {
		return "DNS resolution failed"
	}
	var cert *tls.CertificateVerificationError
	var unknown x509.UnknownAuthorityError
	var invalid x509.CertificateInvalidError
	var hostname x509.HostnameError
	if errors.As(err, &cert) || errors.As(err, &unknown) || errors.As(err, &invalid) || errors.As(err, &hostname) {
		return "TLS certificate verification failed"
	}
	switch {
	case errors.Is(err, syscall.ECONNREFUSED):
		return "connection refused"
	case errors.Is(err, syscall.ENETUNREACH), errors.Is(err, syscall.EHOSTUNREACH):
		return "network or host unreachable"
	}
	var nerr net.Error
	if errors.As(err, &nerr) && nerr.Timeout() {
		return "connection timed out"
	}
	return "unclassified error; check PostgreSQL logs and connection settings"
}

func validSQLState(code string) bool {
	if len(code) != 5 {
		return false
	}
	for _, c := range code {
		if !(c >= '0' && c <= '9' || c >= 'A' && c <= 'Z') {
			return false
		}
	}
	return true
}
