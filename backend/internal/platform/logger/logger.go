package logger

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"log/slog"
	"os"
)

func New(c config.Config) *slog.Logger {
	var level slog.Level
	_ = level.UnmarshalText([]byte(c.LogLevel))
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
}
