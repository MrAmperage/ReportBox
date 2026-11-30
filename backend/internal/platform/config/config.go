package config

import (
	"fmt"
	"net"
	"os"
	"strings"
)

type Config struct {
	HTTPAddress string
	DatabaseURL string
	FrontendDir string
	LogLevel    string
}

func env(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok {
		return v
	}
	return fallback
}

func Load() (Config, error) {
	c := Config{
		HTTPAddress: env("HTTP_ADDRESS", ":8080"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		FrontendDir: env("FRONTEND_DIR", ""),
		LogLevel:    strings.ToLower(env("LOG_LEVEL", "info")),
	}
	if _, _, err := net.SplitHostPort(c.HTTPAddress); err != nil {
		return Config{}, fmt.Errorf("invalid HTTP_ADDRESS: %w", err)
	}
	if strings.TrimSpace(c.DatabaseURL) == "" {
		return Config{}, fmt.Errorf("DATABASE_URL is required")
	}
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		return Config{}, fmt.Errorf("invalid LOG_LEVEL")
	}
	return c, nil
}
