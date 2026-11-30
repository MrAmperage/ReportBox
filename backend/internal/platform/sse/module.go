package sse

import (
	"context"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"go.uber.org/fx"
)

func provide(lc fx.Lifecycle, bus *events.Bus, auth *authentication.Service) *Broker {
	b := New(bus, auth)
	lc.Append(fx.Hook{OnStop: func(context.Context) error { b.Close(); return nil }})
	return b
}
func routes(b *Broker) httpserver.Routes {
	return httpserver.Routes{Register: func(r chi.Router) { r.Get("/api/events", b.ServeHTTP) }, BeforeShutdown: b.Close}
}

var Module = fx.Module("sse", fx.Provide(provide), fx.Provide(fx.Annotate(routes, fx.ResultTags(`group:"http_routes"`))))
