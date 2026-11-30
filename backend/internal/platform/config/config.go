package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
)

type DatabaseConfig struct {
	Host     string
	Port     int
	Name     string
	User     string
	Password string
	SSLMode  string
}

// DSN builds a PostgreSQL connection URL. Never write its value to logs.
func (c DatabaseConfig) DSN() string {
	u := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(c.User, c.Password),
		Host:     net.JoinHostPort(c.Host, strconv.Itoa(c.Port)),
		Path:     "/" + c.Name,
		RawPath:  "/" + url.PathEscape(c.Name),
		RawQuery: url.Values{"sslmode": {c.SSLMode}}.Encode(),
	}
	return u.String()
}

type Config struct {
	HTTPAddress string
	Database    DatabaseConfig
	FrontendDir string
	LogLevel    string
}

func env(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok {
		return v
	}
	return fallback
}

func loadDatabase() (DatabaseConfig, error) {
	port, err := strconv.Atoi(env("POSTGRES_PORT", "5432"))
	if err != nil || port < 1 || port > 65535 {
		return DatabaseConfig{}, fmt.Errorf("POSTGRES_PORT must be an integer between 1 and 65535")
	}
	c := DatabaseConfig{
		Host:     env("POSTGRES_HOST", "localhost"),
		Port:     port,
		Name:     env("POSTGRES_DB", "reportbox"),
		User:     env("POSTGRES_USER", "reportbox"),
		Password: os.Getenv("POSTGRES_PASSWORD"),
		SSLMode:  strings.ToLower(env("POSTGRES_SSLMODE", "disable")),
	}
	if c.Host == "" || strings.ContainsAny(c.Host, " /\\\t\r\n@?#%[],") || (strings.Contains(c.Host, ":") && net.ParseIP(c.Host) == nil) {
		return DatabaseConfig{}, fmt.Errorf("POSTGRES_HOST must be a hostname or IP address without a port or brackets")
	}
	if strings.TrimSpace(c.Name) == "" {
		return DatabaseConfig{}, fmt.Errorf("POSTGRES_DB is required")
	}
	if strings.TrimSpace(c.User) == "" {
		return DatabaseConfig{}, fmt.Errorf("POSTGRES_USER is required")
	}
	if c.Password == "" {
		return DatabaseConfig{}, fmt.Errorf("POSTGRES_PASSWORD is required")
	}
	switch c.SSLMode {
	case "disable", "allow", "prefer", "require", "verify-ca", "verify-full":
	default:
		return DatabaseConfig{}, fmt.Errorf("invalid POSTGRES_SSLMODE")
	}
	return c, nil
}

func Load() (Config, error) {
	c := Config{
		HTTPAddress: env("HTTP_ADDRESS", ":8080"),
		FrontendDir: env("FRONTEND_DIR", ""),
		LogLevel:    strings.ToLower(env("LOG_LEVEL", "info")),
	}
	if _, _, err := net.SplitHostPort(c.HTTPAddress); err != nil {
		return Config{}, fmt.Errorf("invalid HTTP_ADDRESS: %w", err)
	}
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		return Config{}, fmt.Errorf("invalid LOG_LEVEL")
	}
	var err error
	c.Database, err = loadDatabase()
	if err != nil {
		return Config{}, err
	}
	return c, nil
}
