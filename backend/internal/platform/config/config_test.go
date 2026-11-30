package config

import (
	"net/url"
	"strings"
	"testing"
)

func setTestEnv(t *testing.T) {
	t.Helper()
	for key, value := range map[string]string{
		"POSTGRES_HOST": "postgres", "POSTGRES_PORT": "5432",
		"POSTGRES_DB": "reportbox", "POSTGRES_USER": "reportbox",
		"POSTGRES_PASSWORD": "test-secret", "POSTGRES_SSLMODE": "disable",
		"HTTP_ADDRESS": ":8080", "LOG_LEVEL": "info", "FRONTEND_DIR": "",
	} {
		t.Setenv(key, value)
	}
}

func TestLoad(t *testing.T) {
	setTestEnv(t)
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.Database.Host != "postgres" || c.Database.Port != 5432 || c.Database.Name != "reportbox" || c.Database.User != "reportbox" || c.Database.Password != "test-secret" || c.Database.SSLMode != "disable" {
		t.Fatal("unexpected database configuration")
	}
	if c.Database.DSN() != "postgres://reportbox:test-secret@postgres:5432/reportbox?sslmode=disable" {
		t.Fatal("unexpected DSN")
	}
}

func TestLoadInvalid(t *testing.T) {
	for _, tc := range []struct{ key, value string }{
		{"POSTGRES_PASSWORD", ""}, {"POSTGRES_PORT", "0"},
		{"POSTGRES_PORT", "65536"}, {"POSTGRES_PORT", "invalid"},
		{"POSTGRES_HOST", ""}, {"POSTGRES_HOST", "localhost:5432"},
		{"POSTGRES_HOST", "postgres?sslmode=disable"},
		{"POSTGRES_USER", ""}, {"POSTGRES_DB", ""},
		{"POSTGRES_SSLMODE", "invalid"}, {"HTTP_ADDRESS", "invalid"},
		{"LOG_LEVEL", "invalid"},
	} {
		t.Run(tc.key+"/"+tc.value, func(t *testing.T) {
			setTestEnv(t)
			t.Setenv(tc.key, tc.value)
			_, err := Load()
			if err == nil || !strings.Contains(err.Error(), tc.key) {
				t.Fatalf("expected validation error for %s, got %v", tc.key, err)
			}
		})
	}
}

func TestDSNEscaping(t *testing.T) {
	c := DatabaseConfig{
		Host: "2001:db8::1", Port: 5433, Name: "db/with?#% space",
		User: "user@domain", Password: "pass@:#%/? +$&=", SSLMode: "verify-full",
	}
	u, err := url.Parse(c.DSN())
	if err != nil {
		t.Fatal("invalid DSN")
	}
	password, ok := u.User.Password()
	if !ok || password != c.Password || u.User.Username() != c.User || u.Hostname() != c.Host || u.Port() != "5433" || u.Path != "/"+c.Name || u.Query().Get("sslmode") != c.SSLMode {
		t.Fatal("DSN did not preserve connection parameters")
	}
}
