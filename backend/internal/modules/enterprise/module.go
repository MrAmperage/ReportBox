package enterprise

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"go.uber.org/fx"
)

// Model registration must not depend on the database or service constructors.
// Otherwise the database's db_models input would create a dependency cycle.
func model() database.Model { return database.Model{Value: &Enterprise{}} }

var Module = fx.Module("enterprise",
	fx.Provide(fx.Annotate(model, fx.ResultTags(`group:"db_models"`))),
	fx.Provide(newRepository, fx.Private),
	fx.Provide(newService),
)
