package authentication

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"go.uber.org/fx"
)

type settings struct {
	secure          bool
	login, password string
}

func loadSettings() (settings, error) {
	raw := os.Getenv("AUTH_COOKIE_SECURE")
	if raw == "" {
		raw = "true"
	}
	secure, err := strconv.ParseBool(raw)
	if err != nil {
		return settings{}, fmt.Errorf("invalid AUTH_COOKIE_SECURE")
	}
	login := os.Getenv("AUTH_BOOTSTRAP_LOGIN")
	if login == "" {
		login = "system"
	}
	login, err = normalizeLogin(login)
	if err != nil {
		return settings{}, fmt.Errorf("invalid AUTH_BOOTSTRAP_LOGIN")
	}
	return settings{secure: secure, login: login, password: os.Getenv("AUTH_BOOTSTRAP_PASSWORD")}, nil
}

type params struct {
	fx.In
	Lifecycle     fx.Lifecycle
	Events        *events.Bus
	Logger        *slog.Logger
	DB            *database.Database
	Enterprises   *enterprise.Service
	Settings      settings
	Definitions   []Definition          `group:"auth_permissions"`
	Sources       []accesspolicy.Source `group:"schema_sources"`
	Notifications []accesspolicy.Event  `group:"public_events"`
}

func newService(p params) (*Service, error) {
	defs, err := catalog(p.Definitions)
	if err != nil {
		return nil, err
	}
	permissions := make(map[string]bool, len(defs))
	for code, d := range defs {
		permissions[code] = d.Global
	}
	policies, err := accesspolicy.New(p.Sources, p.Notifications, permissions)
	if err != nil {
		return nil, err
	}
	s := &Service{policies: policies, events: p.Events, log: p.Logger, db: p.DB.ORM, enterprises: p.Enterprises, catalog: defs, settings: p.Settings, limiter: newLimiter(), hashSlots: make(chan struct{}, 2)}
	var cancel context.CancelFunc
	var done chan struct{}
	p.Lifecycle.Append(fx.Hook{OnStart: func(ctx context.Context) error {
		defer func() { s.settings.password = "" }()
		dummy, err := hashPassword(strings.Repeat("x", 32))
		if err != nil {
			return err
		}
		s.dummyHash = dummy
		if err := s.bootstrap(ctx); err != nil {
			return err
		}
		if err := s.cleanup(ctx); err != nil {
			return fmt.Errorf("session cleanup: %w", err)
		}
		var worker context.Context
		worker, cancel = context.WithCancel(context.Background())
		done = make(chan struct{})
		go func() {
			defer close(done)
			ticker := time.NewTicker(time.Hour)
			defer ticker.Stop()
			for {
				select {
				case <-worker.Done():
					return
				case <-ticker.C:
					ctx, stop := context.WithTimeout(worker, 10*time.Second)
					if err := s.cleanup(ctx); err != nil && worker.Err() == nil {
						p.Logger.Warn("session cleanup failed")
					}
					stop()
				}
			}
		}()
		return nil
	}, OnStop: func(ctx context.Context) error {
		if cancel == nil {
			return nil
		}
		cancel()
		select {
		case <-done:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}})
	return s, nil
}
func models() []database.Model {
	return []database.Model{{Value: &Role{}}, {Value: &Permission{}}, {Value: &RolePermission{}}, {Value: &User{}}, {Value: &Session{}}}
}
func routes(s *Service) httpserver.Routes {
	return httpserver.Routes{Register: func(r chi.Router) {
		r.Group(func(r chi.Router) {
			r.Use(bindEnterpriseRequestContext)
			s.registerRoutes(r)
		})
		s.registerOrganizationContextRoutes(r)
	}}
}

var Module = fx.Module("authentication",
	fx.Provide(fx.Annotate(models, fx.ResultTags(`group:"db_models,flatten"`))),
	fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"auth_permissions,flatten"`))),
	fx.Provide(fx.Annotate(AdministrativeSourcePolicies, fx.ResultTags(`group:"schema_sources,flatten"`))),
	fx.Provide(fx.Annotate(AdministrativeEventPolicies, fx.ResultTags(`group:"public_events,flatten"`))),
	fx.Provide(loadSettings, fx.Private), fx.Provide(newService),
	fx.Provide(fx.Annotate(routes, fx.ResultTags(`group:"http_routes"`))),
)

const sessionLifetime = 24 * time.Hour
