package httpserver

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/platform/clientip"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/frontend"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"go.uber.org/fx"
	"sync/atomic"
)

// Routes are contributed by application modules via Fx, independently of the HTTP server.
type Routes struct {
	Register       func(chi.Router)
	BeforeShutdown func()
}
type RouteParams struct {
	fx.In
	Routes []Routes `group:"http_routes"`
}

func Register(lc fx.Lifecycle, shutdown fx.Shutdowner, c config.Config, db *database.Database, log *slog.Logger, modules RouteParams) error {
	static, err := frontend.New(c.FrontendDir)
	if err != nil {
		return err
	}
	var ready atomic.Bool
	r := chi.NewRouter()
	r.Use(middleware.RequestID, middleware.Recoverer, clientip.Middleware(c.TrustedProxyCIDRs))
	r.Get("/health/live", func(w http.ResponseWriter, r *http.Request) { respond(w, 200, "ok") })
	r.Get("/health/ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if !ready.Load() || db.SQL.PingContext(ctx) != nil {
			respond(w, 503, "not_ready")
			return
		}
		respond(w, 200, "ready")
	})
	r.Get("/api/status", func(w http.ResponseWriter, r *http.Request) { respond(w, 200, "ok") })
	for _, module := range modules.Routes {
		module.Register(r)
	}
	r.NotFound(static.ServeHTTP)
	s := &http.Server{Addr: c.HTTPAddress, Handler: r, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 1 << 20}
	// No global WriteTimeout: future SSE handlers need streaming-specific deadlines.
	lc.Append(fx.Hook{
		OnStart: func(ctx context.Context) error {
			listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", s.Addr)
			if err != nil {
				return err
			}
			ready.Store(true)
			go func() {
				if err := s.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
					ready.Store(false)
					log.Error("HTTP server failed", "error", err)
					_ = shutdown.Shutdown(fx.ExitCode(1))
				}
			}()
			log.Info("HTTP server ready", "address", listener.Addr().String())
			return nil
		},
		OnStop: func(ctx context.Context) error {
			ready.Store(false)
			for _, module := range modules.Routes {
				if module.BeforeShutdown != nil {
					module.BeforeShutdown()
				}
			}
			ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
			defer cancel()
			if err := s.Shutdown(ctx); err != nil {
				_ = s.Close()
				return err
			}
			return nil
		},
	})
	return nil
}
func respond(w http.ResponseWriter, code int, status string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": status})
}
