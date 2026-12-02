package app

import (
	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	jsonaccounts "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine/accounts"
	jsonorganizations "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine/organizations"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/navigation"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/logger"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/sse"
	"go.uber.org/fx"
	"time"
)

func New() *fx.App { return fx.New(options()...) }
func options() []fx.Option {
	return []fx.Option{
		fx.StartTimeout(45 * time.Second), fx.StopTimeout(30 * time.Second),
		fx.Provide(config.Load, logger.New, database.New),
		events.Module, enterprise.Module, authentication.Module, jsonengine.Module, jsonorganizations.Module, jsonaccounts.Module,
		fx.Provide(jsonengine.NewNavigationSchemas), navigation.Module, sse.Module, fx.Invoke(httpserver.Register),
	}
}
