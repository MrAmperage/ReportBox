package authentication

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// A System identity stays global in the account table. Only its effective access
// is scoped to the current session's selected organization.
func (p Principal) IsSystemAccount() bool {
	return p.Role.Kind == kindSystem && p.User.EnterpriseID == nil && p.Role.EnterpriseID == nil
}

func (p Principal) EffectiveEnterpriseID() *uuid.UUID {
	if p.IsSystemAccount() {
		return p.ActiveEnterpriseID
	}
	if p.Role.Kind != kindSystem && p.User.EnterpriseID != nil && sameEnterprise(p.User.EnterpriseID, p.Role.EnterpriseID) {
		return p.User.EnterpriseID
	}
	return nil
}

func (p Principal) IsGlobal() bool { return p.IsSystemAccount() && p.ActiveEnterpriseID == nil }

const contextHeader = "X-ReportBox-Context"
const globalContext = "system"

type expectedContextKey struct{}

func withExpectedContext(ctx context.Context, expected string) context.Context {
	return context.WithValue(ctx, expectedContextKey{}, expected)
}

func (p Principal) contextKey() string {
	if eid := p.EffectiveEnterpriseID(); eid != nil {
		return eid.String()
	}
	return globalContext
}

// Check inside the same transaction as authorization. An old tab cannot use a
// shared route against a new context. Legacy unmarked HTTP calls are permitted
// for a global System or a fixed-membership tenant, never a selected System.
func checkRequestContext(ctx context.Context, p Principal) error {
	expected, bound := ctx.Value(expectedContextKey{}).(string)
	if !bound {
		return nil
	} // trusted internal Go call, not an HTTP request
	if expected == "" {
		if p.IsSystemAccount() && !p.IsGlobal() {
			return ErrConflict
		}
		return nil
	}
	if expected != p.contextKey() {
		return ErrConflict
	}
	return nil
}

func bindEnterpriseRequestContext(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/enterprises" || strings.HasPrefix(r.URL.Path, "/api/enterprises/") {
			r = r.WithContext(withExpectedContext(r.Context(), r.Header.Get(contextHeader)))
		}
		next.ServeHTTP(w, r)
	})
}

type OrganizationContextOption struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

// Only System may list selectable active organizations, even while using a tenant.
// This profile-only endpoint does not grant access to the global enterprise API.
func (s *Service) OrganizationContexts(ctx context.Context, token string) ([]OrganizationContextOption, error) {
	out := []OrganizationContextOption{}
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
		if !p.IsSystemAccount() {
			return ErrForbidden
		}
		active := true
		rows, err := s.enterprises.WithTransaction(tx).List(ctx, enterprise.ListOptions{All: true, IsActive: &active})
		if err != nil {
			return err
		}
		for _, row := range rows {
			out = append(out, OrganizationContextOption{ID: row.ID, Name: row.Name})
		}
		return nil
	})
	return out, err
}

// Save the session's active context and the account's last selection atomically.
// Other sessions keep their own active context until a subsequent login or save.
func (s *Service) SetOrganizationContext(ctx context.Context, token string, selected *uuid.UUID) (Principal, error) {
	var result Principal
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if !p.IsSystemAccount() {
			return ErrForbidden
		}
		if selected != nil && *selected == uuid.Nil {
			return ErrInvalid
		}
		next, err := s.principal(tx, p.User.ID, selected, false)
		if err != nil {
			return err
		}
		if !sameEnterprise(next.ActiveEnterpriseID, selected) {
			return ErrForbidden
		}
		if err := tx.Model(&User{}).Where("id = ?", p.User.ID).Update("selected_enterprise_id", selected).Error; err != nil {
			return err
		}
		if err := tx.Model(&Session{}).Where("id = ?", p.SessionID).Update("active_enterprise_id", selected).Error; err != nil {
			return err
		}
		next.SessionID = p.SessionID
		result = next
		return nil
	})
	if err == nil {
		s.access.invalidate(accessChange{SessionID: result.SessionID})
	}
	return result, err
}

func (s *Service) registerOrganizationContextRoutes(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(s.CSRF)
		r.Get("/api/auth/organization-context", func(w http.ResponseWriter, r *http.Request) {
			out, err := s.OrganizationContexts(r.Context(), requestToken(r))
			reply(w, http.StatusOK, out, err)
		})
		r.Put("/api/auth/organization-context", func(w http.ResponseWriter, r *http.Request) {
			// Explicit null means global; omission must never silently reset it.
			var d struct {
				EnterpriseID json.RawMessage `json:"enterpriseId"`
			}
			var id *uuid.UUID
			if err := decode(w, r, &d); err != nil || len(d.EnterpriseID) == 0 || json.Unmarshal(d.EnterpriseID, &id) != nil {
				WriteHTTPError(w, ErrInvalid)
				return
			}
			ctx := withExpectedContext(r.Context(), r.Header.Get(contextHeader))
			p, err := s.SetOrganizationContext(ctx, requestToken(r), id)
			reply(w, http.StatusOK, p, err)
		})
	})
}
