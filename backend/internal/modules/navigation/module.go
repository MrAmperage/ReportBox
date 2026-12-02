package navigation

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	schemastore "github.com/MrAmperage/ReportBox/backend/internal/modules/schemas"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"go.uber.org/fx"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Record struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	Items     []Item    `gorm:"type:jsonb;serializer:json;not null"`
	CreatedAt time.Time
	UpdatedAt time.Time
}

func (Record) TableName() string { return "workspace_navigation" }

type service struct {
	auth    *authentication.Service
	schemas *schemastore.NavigationSchemas
	bus     *events.Bus
	log     *slog.Logger
}
type params struct {
	fx.In
	Lifecycle fx.Lifecycle
	DB        *database.Database
	Auth      *authentication.Service
	Schemas   *schemastore.NavigationSchemas
	Bus       *events.Bus
	Log       *slog.Logger
}

func newService(p params) *service {
	s := &service{p.Auth, p.Schemas, p.Bus, p.Log}
	p.Lifecycle.Append(fx.Hook{OnStart: func(ctx context.Context) error {
		return p.DB.ORM.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			var r Record
			err := tx.First(&r, "id = ?", configID).Error
			if err == nil {
				changed := false
				for i := range r.Items {
					grants := []string{}
					seen := map[string]bool{}
					for _, p := range r.Items[i].Permissions {
						if p == "jsonengine.manage" {
							p = "schema.manage"
							changed = true
						}
						if !seen[p] {
							grants = append(grants, p)
							seen[p] = true
						}
					}
					r.Items[i].Permissions = grants
				}
				if changed {
					return tx.Model(&r).Select("Items", "UpdatedAt").Updates(&r).Error
				}
				return nil
			}
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			schemas, err := s.schemas.RootSchemas(tx)
			if err != nil {
				return err
			}
			items := initialItems(schemas)
			if err = validate(items, schemas); err != nil {
				return err
			}
			return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&Record{ID: configID, Items: items}).Error
		})
	}})
	return s
}
func definitions() []authentication.Definition {
	return []authentication.Definition{{Code: manage, Name: "Управление меню", Global: true, DefaultSystem: true}}
}
func models() []database.Model            { return []database.Model{{Value: &Record{}}} }
func routes(s *service) httpserver.Routes { return httpserver.Routes{Register: s.register} }

var Module = fx.Module("navigation", fx.Provide(newService), fx.Provide(fx.Annotate(referenceChecker, fx.ResultTags(`group:"schema_references"`))), fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"auth_permissions,flatten"`))), fx.Provide(fx.Annotate(models, fx.ResultTags(`group:"db_models,flatten"`))), fx.Provide(fx.Annotate(routes, fx.ResultTags(`group:"http_routes"`))))

func (s *service) register(r chi.Router) {
	r.Route("/api/navigation", func(r chi.Router) {
		r.Use(s.auth.CSRF)
		r.Get("/items", s.items)
		r.Get("/config", s.config)
		r.Get("/permissions", s.permissions)
		r.Put("/config", s.save)
	})
}
func scopeOf(p authentication.Principal) string {
	if p.Role.Kind == "system" && p.User.EnterpriseID == nil {
		return "global"
	}
	if p.Role.Kind != "system" && p.User.EnterpriseID != nil {
		return "enterprise"
	}
	return ""
}
func canManage(p authentication.Principal) bool { return scopeOf(p) == "global" && p.Has(manage) }
func reply(w http.ResponseWriter, v any, err error) {
	status, code := 200, ""
	if err != nil {
		status, code = 500, "internal_error"
		switch {
		case errors.Is(err, authentication.ErrUnauthorized):
			status, code = 401, "unauthorized"
		case errors.Is(err, authentication.ErrForbidden):
			status, code = 403, "forbidden"
		case errors.Is(err, authentication.ErrInvalid):
			status, code = 400, "invalid_input"
		}
		v = map[string]string{"error": code}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func (s *service) items(w http.ResponseWriter, r *http.Request) {
	out := []Item{}
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if scopeOf(p) == "" {
			return authentication.ErrForbidden
		}
		var record Record
		if err := tx.First(&record, "id = ?", configID).Error; err != nil {
			return err
		}
		schemas, err := s.schemas.RootSchemas(tx)
		if err != nil {
			return err
		}
		out = visible(record.Items, scopeOf(p), p.Has, schemas)
		return nil
	})
	reply(w, out, err)
}
func (s *service) config(w http.ResponseWriter, r *http.Request) {
	out := []Item{}
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !canManage(p) {
			return authentication.ErrForbidden
		}
		var record Record
		if err := tx.First(&record, "id = ?", configID).Error; err != nil {
			return err
		}
		out = record.Items
		return nil
	})
	reply(w, out, err)
}
func decode(w http.ResponseWriter, r *http.Request) ([]Item, error) {
	kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/json" {
		return nil, authentication.ErrInvalid
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10))
	d.DisallowUnknownFields()
	var items []Item
	if d.Decode(&items) != nil || d.Decode(new(any)) != io.EOF || items == nil {
		return nil, authentication.ErrInvalid
	}
	return items, nil
}
func (s *service) save(w http.ResponseWriter, r *http.Request) {
	items, err := decode(w, r)
	if err != nil {
		reply(w, nil, err)
		return
	}
	err = s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !canManage(p) {
			return authentication.ErrForbidden
		}
		schemas, err := s.schemas.RootSchemas(tx)
		if err != nil {
			return err
		}
		if validate(items, schemas) != nil || !knownPermissions(items, s.auth.PermissionCatalog()) {
			return authentication.ErrInvalid
		}
		record := Record{ID: configID, Items: items}
		result := tx.Model(&record).Select("Items", "UpdatedAt").Updates(&record)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}
		return nil
	})
	if err == nil {
		if e := s.bus.Publish(eventName, events.Scope{}, struct {
			ID uuid.UUID `json:"id"`
		}{configID}); e != nil {
			s.log.Warn("Navigation event failed", "error", e)
		}
	}
	reply(w, items, err)
}

// Independent checker avoids a service dependency cycle and preserves table ownership.
type schemaReferences struct{}

func referenceChecker() schemastore.ReferenceChecker { return schemaReferences{} }
func (schemaReferences) UsesSchema(tx *gorm.DB, id uuid.UUID) (bool, error) {
	var record Record
	if err := tx.First(&record, "id = ?", configID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return false, nil
		}
		return false, err
	}
	for _, item := range record.Items {
		if item.SchemaID != nil && *item.SchemaID == id {
			return true, nil
		}
	}
	return false, nil
}
func knownPermissions(items []Item, catalog []authentication.PermissionMetadata) bool {
	byCode := map[string]bool{}
	for _, p := range catalog {
		byCode[p.ID] = p.Global
	}
	for _, item := range items {
		for _, p := range item.Permissions {
			global, ok := byCode[p]
			if !ok || global != (item.Scope == "global") {
				return false
			}
		}
	}
	return true
}
func (s *service) permissions(w http.ResponseWriter, r *http.Request) {
	out := []authentication.PermissionMetadata{}
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !canManage(p) {
			return authentication.ErrForbidden
		}
		out = s.auth.PermissionCatalog()
		return nil
	})
	reply(w, out, err)
}
