package config

import "testing"

func TestLoad(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://local")
	t.Setenv("HTTP_ADDRESS", ":8080")
	t.Setenv("LOG_LEVEL", "info")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("expected missing database error")
	}
}
