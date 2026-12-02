package schemas

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"go.uber.org/fx"
	"gorm.io/gorm"
)

const manage = "schema.manage"
const eventName = "schema.changed"

type Record struct {
	ID        uuid.UUID       `gorm:"type:uuid;primaryKey" json:"id"`
	Name      string          `gorm:"type:varchar(200);not null" json:"name"`
	Schema    json.RawMessage `gorm:"type:jsonb;serializer:json;not null" json:"schema"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

func (Record) TableName() string { return "schemas" }

// External owners check references using the actor transaction. They must not call back into authentication.
type ReferenceChecker interface {
	UsesSchema(*gorm.DB, uuid.UUID) (bool, error)
}
type service struct {
	auth     *authentication.Service
	bus      *events.Bus
	log      *slog.Logger
	checkers []ReferenceChecker
}
type params struct {
	fx.In
	Lifecycle fx.Lifecycle
	DB        *database.Database
	Auth      *authentication.Service
	Bus       *events.Bus
	Log       *slog.Logger
	Checkers  []ReferenceChecker `group:"schema_references"`
}

func newService(p params) (*service, error) {
	s := &service{auth: p.Auth, bus: p.Bus, log: p.Log, checkers: p.Checkers}
	p.Lifecycle.Append(fx.Hook{OnStart: func(ctx context.Context) error { return p.DB.ORM.WithContext(ctx).Transaction(s.convertLegacy) }})
	return s, nil
}
func definitions() []authentication.Definition {
	return []authentication.Definition{{Code: manage, Name: "Управление схемами", Global: true, DefaultSystem: true}}
}
func models() []database.Model            { return []database.Model{{Value: &Record{}}} }
func routes(s *service) httpserver.Routes { return httpserver.Routes{Register: s.register} }

var Module = fx.Module("schemas", fx.Provide(newService), fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"auth_permissions,flatten"`))), fx.Provide(fx.Annotate(models, fx.ResultTags(`group:"db_models,flatten"`))), fx.Provide(fx.Annotate(routes, fx.ResultTags(`group:"http_routes"`))))

func system(p authentication.Principal) bool {
	return p.Role.Kind == "system" && p.User.EnterpriseID == nil
}
func canReadSource(p authentication.Principal, d sourcePolicy) bool {
	return d.allowsRead(system(p), p.Role.Kind != "system" && p.User.EnterpriseID != nil, p.Has(manage), p.Has(d.Permission))
}
func (s *service) register(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(s.auth.CSRF)
		r.Get("/api/schemas", s.list)
		r.Post("/api/schemas", s.create)
		r.Get("/api/schemas/{id}", s.get)
		r.Put("/api/schemas/{id}", s.save)
		r.Delete("/api/schemas/{id}", s.remove)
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
func (s *service) view(r Record, p authentication.Principal) (Record, error) {
	info, err := inspect(r.Schema)
	if err != nil {
		return Record{}, err
	}
	if !canReadSource(p, sources[info.Source]) {
		return Record{}, authentication.ErrForbidden
	}
	return r, nil
}
func (s *service) list(w http.ResponseWriter, r *http.Request) {
	out := []Record{}
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !system(p) || !p.Has(manage) {
			return authentication.ErrForbidden
		}
		var records []Record
		if err := tx.Order("name, id").Find(&records).Error; err != nil {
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
	var out Record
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
	Name   string          `json:"name"`
	Schema json.RawMessage `json:"schema"`
}

func body(w http.ResponseWriter, r *http.Request, v any) error {
	kind, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || kind != "application/json" {
		return authentication.ErrInvalid
	}
	if Decode(http.MaxBytesReader(w, r.Body, 64<<10), v) != nil {
		return authentication.ErrInvalid
	}
	return nil
}
func (s *service) create(w http.ResponseWriter, r *http.Request) { s.change(w, r, uuid.New(), true) }
func (s *service) save(w http.ResponseWriter, r *http.Request) {
	id, err := recordID(r)
	if err != nil {
		reply(w, nil, err)
		return
	}
	s.change(w, r, id, false)
}
func (s *service) change(w http.ResponseWriter, r *http.Request, id uuid.UUID, create bool) {
	var req update
	if err := body(w, r, &req); err != nil {
		reply(w, nil, err)
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	var out Record
	err := s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !system(p) || !p.Has(manage) {
			return authentication.ErrForbidden
		}
		info, parseErr := inspect(req.Schema)
		if parseErr != nil || !textOK(req.Name) {
			return authentication.ErrInvalid
		}
		record := Record{ID: id}
		if !create {
			if err := tx.First(&record, "id = ?", id).Error; err != nil {
				return err
			}
			old, e := inspect(record.Schema)
			if e != nil || old.Source != info.Source {
				return authentication.ErrInvalid
			}
		}
		if err := s.validateLinks(tx, id, info); err != nil {
			return err
		}
		record.Name = req.Name
		record.Schema = req.Schema
		if create {
			if err := tx.Create(&record).Error; err != nil {
				return err
			}
		} else {
			result := tx.Model(&record).Select("Name", "Schema", "UpdatedAt").Updates(&record)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return gorm.ErrRecordNotFound
			}
		}
		out = record
		return nil
	})
	if err == nil {
		info, _ := inspect(out.Schema)
		s.publish(id, info.Source)
	}
	reply(w, out, err)
}
func (s *service) publish(id uuid.UUID, source string) {
	for _, name := range []string{eventName, "schema." + source + ".changed"} {
		if e := s.bus.Publish(name, events.Scope{}, struct {
			ID uuid.UUID `json:"id"`
		}{id}); e != nil {
			s.log.Warn("Schema event failed", "error", e)
		}
	}
}
func (s *service) remove(w http.ResponseWriter, r *http.Request) {
	id, err := recordID(r)
	if err != nil {
		reply(w, nil, err)
		return
	}
	var rec Record
	err = s.auth.WithRequestActor(r, func(tx *gorm.DB, p authentication.Principal) error {
		if !system(p) || !p.Has(manage) {
			return authentication.ErrForbidden
		}
		if e := tx.First(&rec, "id = ?", id).Error; e != nil {
			return e
		}
		var all []Record
		if e := tx.Find(&all).Error; e != nil {
			return e
		}
		for _, other := range all {
			if other.ID == id {
				continue
			}
			info, e := inspect(other.Schema)
			if e != nil {
				return e
			}
			for _, ref := range info.References {
				if ref == id {
					return authentication.ErrConflict
				}
			}
		}
		for _, checker := range s.checkers {
			used, e := checker.UsesSchema(tx, id)
			if e != nil {
				return e
			}
			if used {
				return authentication.ErrConflict
			}
		}
		return tx.Delete(&rec).Error
	})
	if err == nil {
		info, _ := inspect(rec.Schema)
		s.publish(id, info.Source)
	}
	reply(w, map[string]uuid.UUID{"id": id}, err)
}

// The reserved schemaId property creates a reference in any document object.
// Check existence, compatible access scope and cycles; never interpret presentation fields.
func (s *service) validateLinks(tx *gorm.DB, id uuid.UUID, doc documentInfo) error {
	path := map[uuid.UUID]bool{id: true}
	checked := map[uuid.UUID]int{}
	visits := 0
	var walk func(documentInfo, int) error
	walk = func(current documentInfo, depth int) error {
		if depth > 8 {
			return authentication.ErrInvalid
		}
		for _, ref := range current.References {
			if path[ref] {
				return authentication.ErrInvalid
			}
			if d, ok := checked[ref]; ok && d >= depth {
				continue
			}
			visits++
			if visits > 256 {
				return authentication.ErrInvalid
			}
			var child Record
			if err := tx.First(&child, "id = ?", ref).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return authentication.ErrInvalid
				}
				return err
			}
			info, err := inspect(child.Schema)
			if err != nil || sources[info.Source].Global != sources[current.Source].Global {
				return authentication.ErrInvalid
			}
			path[ref] = true
			if err = walk(info, depth+1); err != nil {
				return err
			}
			delete(path, ref)
			checked[ref] = depth
		}
		return nil
	}
	return walk(doc, 0)
}
