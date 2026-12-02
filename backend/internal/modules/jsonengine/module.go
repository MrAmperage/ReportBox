package jsonengine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"net/http"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"go.uber.org/fx"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const manage = "jsonengine.manage"
const eventName = "jsonengine.schema.updated"

type Record struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey" json:"id"`
	Code      string    `gorm:"type:varchar(100);uniqueIndex;not null" json:"code"`
	Revision  int64     `gorm:"not null" json:"revision"`
	Schema    Schema    `gorm:"type:jsonb;serializer:json;not null" json:"schema"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (Record) TableName() string { return "json_engine_schemas" }

type View struct {
	Record
	Definition Definition `json:"definition"`
}
type service struct {
	auth *authentication.Service
	bus  *events.Bus
	log  *slog.Logger
	defs map[string]Definition
}
type params struct {
	fx.In
	Lifecycle   fx.Lifecycle
	DB          *database.Database
	Auth        *authentication.Service
	Bus         *events.Bus
	Log         *slog.Logger
	Definitions []Definition `group:"jsonengine_definitions"`
}

func newService(p params) (*service, error) {
	s := &service{auth: p.Auth, bus: p.Bus, log: p.Log, defs: map[string]Definition{}}
	for _, d := range p.Definitions {
		if d.Code == "" || d.Permission == "" || d.Validate(d.Default) != nil {
			return nil, fmt.Errorf("invalid JsonEngine definition %q", d.Code)
		}
		if _, ok := s.defs[d.Code]; ok {
			return nil, fmt.Errorf("duplicate JsonEngine definition %q", d.Code)
		}
		s.defs[d.Code] = d
	}
	p.Lifecycle.Append(fx.Hook{OnStart: func(ctx context.Context) error {
		return p.DB.ORM.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			for _, d := range s.defs {
				r := Record{ID: uuid.New(), Code: d.Code, Revision: 1, Schema: d.Default}
				if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "code"}}, DoNothing: true}).Create(&r).Error; err != nil {
					return err
				}
			}
			return nil
		})
	}})
	return s, nil
}
func definitions() []authentication.Definition {
	return []authentication.Definition{{Code: manage, Name: "Управление схемами справочников", Global: true, DefaultSystem: true}}
}
func models() []database.Model            { return []database.Model{{Value: &Record{}}} }
func routes(s *service) httpserver.Routes { return httpserver.Routes{Register: s.register} }

var Module = fx.Module("jsonengine", fx.Provide(newService), fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"auth_permissions,flatten"`))), fx.Provide(fx.Annotate(models, fx.ResultTags(`group:"db_models,flatten"`))), fx.Provide(fx.Annotate(routes, fx.ResultTags(`group:"http_routes"`))))

func system(p authentication.Principal) bool {
	return p.Role.Kind == "system" && p.User.EnterpriseID == nil
}

// Only configuration, not entity records, may be read across scopes by System.
func canReadDefinition(p authentication.Principal, d Definition) bool {
	tenant := p.Role.Kind != "system" && p.User.EnterpriseID != nil
	return d.allowsRead(system(p), tenant, p.Has(manage), p.Has(d.Permission))
}
func (s *service) register(r chi.Router) {
	r.Route("/api/json-engine", func(r chi.Router) {
		r.Use(s.auth.CSRF)
		r.Get("/schemas", s.list)
		r.Get("/schemas/by-code/{code}", s.getByCode)
		r.Get("/schemas/{id}", s.get)
		r.Put("/schemas/{id}", s.save)
		r.Post("/schemas/{id}/reset", s.reset)
	})
}
func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func reply(w http.ResponseWriter, v any, err error) {
	if err == nil {
		respond(w, 200, v)
		return
	}
	status, code := 500, "internal_error"
	switch {
	case errors.Is(err, authentication.ErrUnauthorized):
		status, code = 401, "unauthorized"
	case errors.Is(err, authentication.ErrForbidden):
		status, code = 403, "forbidden"
	case errors.Is(err, authentication.ErrInvalid):
		status, code = 400, "invalid_input"
	case errors.Is(err, authentication.ErrConflict):
		status, code = 409, "conflict"
	case errors.Is(err, gorm.ErrRecordNotFound):
		status, code = 404, "not_found"
	}
	respond(w, status, map[string]string{"error": code})
}
func (s *service) view(r Record, p authentication.Principal) (View, error) {
	d, ok := s.defs[r.Code]
	if !ok {
		return View{}, gorm.ErrRecordNotFound
	}
	if !canReadDefinition(p, d) {
		return View{}, authentication.ErrForbidden
	}
	return View{Record: r, Definition: d}, nil
}
func (s *service) list(w http.ResponseWriter, r *http.Request) {
	out := []View{}
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !system(p) || !p.Has(manage) {
			return authentication.ErrForbidden
		}
		var records []Record
		if err := tx.Order("code").Find(&records).Error; err != nil {
			return err
		}
		for _, record := range records {
			if v, e := s.view(record, p); e == nil {
				out = append(out, v)
			}
		}
		return nil
	})
	reply(w, out, err)
}
func recordID(r *http.Request) (uuid.UUID, error) {
	id, e := uuid.Parse(chi.URLParam(r, "id"))
	if e != nil || id == uuid.Nil {
		return uuid.Nil, authentication.ErrInvalid
	}
	return id, nil
}
func (s *service) get(w http.ResponseWriter, r *http.Request) {
	id, err := recordID(r)
	if err != nil {
		reply(w, nil, err)
		return
	}
	var out View
	err = s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		var record Record
		if e := tx.First(&record, "id = ?", id).Error; e != nil {
			return e
		}
		var e error
		out, e = s.view(record, p)
		return e
	})
	reply(w, out, err)
}

type update struct {
	Revision int64  `json:"revision"`
	Schema   Schema `json:"schema"`
}
type resetRequest struct {
	Revision int64 `json:"revision"`
}

func body(w http.ResponseWriter, r *http.Request, v any) error {
	kind, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || kind != "application/json" {
		return authentication.ErrInvalid
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if Decode(r.Body, v) != nil {
		return authentication.ErrInvalid
	}
	return nil
}
func (s *service) save(w http.ResponseWriter, r *http.Request) {
	var d update
	if err := body(w, r, &d); err != nil {
		reply(w, nil, err)
		return
	}
	s.change(w, r, d.Revision, &d.Schema)
}
func (s *service) reset(w http.ResponseWriter, r *http.Request) {
	var d resetRequest
	if err := body(w, r, &d); err != nil {
		reply(w, nil, err)
		return
	}
	s.change(w, r, d.Revision, nil)
}
func (s *service) change(w http.ResponseWriter, r *http.Request, rev int64, doc *Schema) {
	id, err := recordID(r)
	if err != nil || rev < 1 {
		reply(w, nil, authentication.ErrInvalid)
		return
	}
	var out View
	err = s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !system(p) || !p.Has(manage) {
			return authentication.ErrForbidden
		}
		var record Record
		if e := tx.First(&record, "id = ?", id).Error; e != nil {
			return e
		}
		d, ok := s.defs[record.Code]
		if !ok {
			return gorm.ErrRecordNotFound
		}
		if record.Revision != rev {
			return authentication.ErrConflict
		}
		schema := d.Default
		if doc != nil {
			schema = *doc
		}
		if d.Validate(schema) != nil {
			return authentication.ErrInvalid
		}
		record.Schema = schema
		record.Revision++
		result := tx.Model(&record).Where("revision = ?", rev).Select("Schema", "Revision", "UpdatedAt").Updates(&record)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return authentication.ErrConflict
		}
		out = View{Record: record, Definition: d}
		return nil
	})
	if err == nil {
		// The management notification and the source-specific reader notification
		// contain only the schema UUID. Explicit SSE policies gate each source.
		for _, name := range []string{eventName, "jsonengine.schema." + out.Code + ".updated"} {
			if e := s.bus.Publish(name, events.Scope{}, struct {
				ID uuid.UUID `json:"id"`
			}{id}); e != nil {
				s.log.Warn("JsonEngine event failed", "error", e)
			}
		}
	}
	reply(w, out, err)
}

func (s *service) getByCode(w http.ResponseWriter, r *http.Request) {
	code := chi.URLParam(r, "code")
	var out View
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		d, ok := s.defs[code]
		if !ok {
			return gorm.ErrRecordNotFound
		}
		if !canReadDefinition(p, d) {
			return authentication.ErrForbidden
		}
		var record Record
		if e := tx.First(&record, "code = ?", code).Error; e != nil {
			return e
		}
		out = View{Record: record, Definition: d}
		return nil
	})
	reply(w, out, err)
}
