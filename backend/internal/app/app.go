package app

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/logger"
	"go.uber.org/fx"
	"time"
)

func New() *fx.App {
	return fx.New(
		fx.StartTimeout(45*time.Second), fx.StopTimeout(30*time.Second),
		fx.Provide(config.Load, logger.New, database.New),
		fx.Invoke(httpserver.Register),
	)
}
