package authentication

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/clientip"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const cookieName = "reportbox_session"
const csrfHeader = "X-ReportBox-CSRF"

type principalKey struct{}

func PrincipalFromContext(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey{}).(Principal)
	return p, ok
}

// Require authenticates requests. Scope checks must also be performed on each resource.
// Future state-changing handlers must use CSRF and recheck permissions in their transaction.
func (s *Service) Require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, err := s.Authenticate(r.Context(), requestToken(r))
		if err != nil {
			writeError(w, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
	})
}
func (s *Service) CSRF(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if r.Header.Get(csrfHeader) != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
				writeError(w, ErrForbidden)
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" {
				u, err := url.Parse(origin)
				scheme := "http"
				if s.settings.secure {
					scheme = "https"
				}
				if err != nil || u.Scheme != scheme || !strings.EqualFold(u.Host, r.Host) || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
					writeError(w, ErrForbidden)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}
func requestToken(r *http.Request) string {
	c, e := r.Cookie(cookieName)
	if e != nil {
		return ""
	}
	return c.Value
}
func (s *Service) cookie(w http.ResponseWriter, token string, clear, remember bool) {
	c := &http.Cookie{Name: cookieName, Value: token, Path: "/", HttpOnly: true, Secure: s.settings.secure, SameSite: http.SameSiteStrictMode}
	if remember {
		c.MaxAge = int(sessionLifetime.Seconds())
		c.Expires = time.Now().Add(sessionLifetime)
	}
	if clear {
		c.Value = ""
		c.MaxAge = -1
		c.Expires = time.Unix(1, 0)
	}
	http.SetCookie(w, c)
}
func jsonResponse(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if status != 204 {
		_ = json.NewEncoder(w).Encode(v)
	}
}
func writeError(w http.ResponseWriter, err error) {
	status, msg := 500, "internal_error"
	switch {
	case errors.Is(err, ErrInvalid), errors.Is(err, enterprise.ErrInvalidInput):
		status, msg = 400, "invalid_input"
	case errors.Is(err, ErrUnauthorized):
		status, msg = 401, "unauthorized"
	case errors.Is(err, ErrForbidden):
		status, msg = 403, "forbidden"
	case errors.Is(err, ErrNotFound), errors.Is(err, enterprise.ErrNotFound):
		status, msg = 404, "not_found"
	case errors.Is(err, ErrConflict):
		status, msg = 409, "conflict"
	case errors.Is(err, ErrRateLimited):
		status, msg = 429, "rate_limited"
		w.Header().Set("Retry-After", "60")
	}
	jsonResponse(w, status, map[string]string{"error": msg})
}
func decode(w http.ResponseWriter, r *http.Request, v any) error {
	typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || typ != "application/json" {
		return ErrInvalid
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return ErrInvalid
	}
	if err := d.Decode(new(any)); err != io.EOF {
		return ErrInvalid
	}
	return nil
}
func idParam(r *http.Request, key string) (uuid.UUID, error) {
	id, err := uuid.Parse(chi.URLParam(r, key))
	if err != nil || id == uuid.Nil {
		return uuid.Nil, ErrInvalid
	}
	return id, nil
}
func pagination(r *http.Request) (int, int, error) {
	q := r.URL.Query()
	if !q.Has("limit") && !q.Has("offset") {
		return -1, 0, nil
	}
	limit, offset := 50, 0
	var err error
	if v := q.Get("limit"); v != "" {
		limit, err = strconv.Atoi(v)
		if err != nil {
			return 0, 0, ErrInvalid
		}
	}
	if v := q.Get("offset"); v != "" {
		offset, err = strconv.Atoi(v)
		if err != nil {
			return 0, 0, ErrInvalid
		}
	}
	if !validPage(limit, offset) {
		return 0, 0, ErrInvalid
	}
	return limit, offset, nil
}
func reply(w http.ResponseWriter, status int, v any, err error) {
	if err != nil {
		writeError(w, err)
		return
	}
	jsonResponse(w, status, v)
}

type loginBody struct {
	Login      string `json:"login"`
	Password   string `json:"password"`
	RememberMe *bool  `json:"rememberMe,omitempty"`
}
type passwordBody struct {
	Password string `json:"password"`
}
type changePasswordBody struct {
	OldPassword string `json:"oldPassword"`
	NewPassword string `json:"newPassword"`
}
type activityBody struct {
	IsActive *bool `json:"isActive"`
}
type enterpriseBody struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Timezone    string `json:"timezone"`
}

func (d enterpriseBody) details() enterprise.Details {
	return enterprise.Details{Name: d.Name, Description: d.Description, Timezone: d.Timezone}
}

type enterpriseView struct {
	ID          uuid.UUID `json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Timezone    string    `json:"timezone"`
	IsActive    bool      `json:"isActive"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

func view(e enterprise.Enterprise) enterpriseView {
	return enterpriseView{e.ID, e.Name, e.Description, e.Timezone, e.IsActive, e.CreatedAt, e.UpdatedAt}
}
func (s *Service) registerRoutes(r chi.Router) {
	r.Route("/api/auth", func(r chi.Router) {
		r.Use(s.CSRF)
		r.Post("/login", func(w http.ResponseWriter, r *http.Request) {
			var d loginBody
			if err := decode(w, r, &d); err != nil {
				writeError(w, err)
				return
			}
			token, p, err := s.Login(r.Context(), d.Login, d.Password, clientip.FromRequest(r), r.UserAgent())
			if err != nil {
				writeError(w, err)
				return
			}
			s.cookie(w, token, false, d.RememberMe == nil || *d.RememberMe)
			reply(w, 200, p, nil)
		})
		r.Post("/logout", func(w http.ResponseWriter, r *http.Request) {
			err := s.Logout(r.Context(), requestToken(r))
			if err != nil && !errors.Is(err, ErrUnauthorized) {
				writeError(w, err)
				return
			}
			s.cookie(w, "", true, false)
			reply(w, 204, nil, nil)
		})
		r.Get("/me", func(w http.ResponseWriter, r *http.Request) {
			p, err := s.Authenticate(r.Context(), requestToken(r))
			reply(w, 200, p, err)
		})
		r.Get("/sessions", func(w http.ResponseWriter, r *http.Request) {
			v, err := s.Sessions(r.Context(), requestToken(r))
			reply(w, 200, v, err)
		})
		r.Delete("/sessions/{id}", func(w http.ResponseWriter, r *http.Request) {
			id, err := idParam(r, "id")
			if err != nil {
				writeError(w, err)
				return
			}
			reply(w, 204, nil, s.RevokeSession(r.Context(), requestToken(r), id))
		})
		r.Post("/change-password", func(w http.ResponseWriter, r *http.Request) {
			var d changePasswordBody
			if err := decode(w, r, &d); err != nil {
				writeError(w, err)
				return
			}
			err := s.ChangePassword(r.Context(), requestToken(r), d.OldPassword, d.NewPassword)
			if err == nil {
				s.cookie(w, "", true, false)
			}
			reply(w, 204, nil, err)
		})
	})
	r.Route("/api/enterprises", func(r chi.Router) {
		r.Use(s.CSRF)
		r.Get("/", s.listEnterprisesHTTP)
		r.Post("/", s.createEnterpriseHTTP)
		r.Route("/{enterpriseId}", func(r chi.Router) {
			r.Get("/", s.getEnterpriseHTTP)
			r.Put("/", s.updateEnterpriseHTTP)
			r.Patch("/activity", s.enterpriseActivityHTTP)
			r.Get("/permissions", s.permissionsHTTP)
			r.Get("/roles", s.rolesHTTP)
			r.Get("/roles/{id}", s.roleHTTP)
			r.Post("/roles", s.createRoleHTTP)
			r.Put("/roles/{id}", s.updateRoleHTTP)
			r.Delete("/roles/{id}", s.deleteRoleHTTP)
			r.Get("/users", s.usersHTTP)
			r.Get("/users/{id}", s.userHTTP)
			r.Post("/users", s.createUserHTTP)
			r.Put("/users/{id}", s.updateUserHTTP)
			r.Patch("/users/{id}/activity", s.userActivityHTTP)
			r.Post("/users/{id}/password", s.resetPasswordHTTP)
		})
	})
}
func (s *Service) listEnterprisesHTTP(w http.ResponseWriter, r *http.Request) {
	l, o, err := pagination(r)
	if err != nil {
		writeError(w, err)
		return
	}
	opts := enterprise.ListOptions{Limit: l, Offset: o}
	if l == -1 {
		opts = enterprise.ListOptions{All: true}
	}
	if v := r.URL.Query().Get("isActive"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			writeError(w, ErrInvalid)
			return
		}
		opts.IsActive = &b
	}
	rows, err := s.ListEnterprises(r.Context(), requestToken(r), opts)
	out := []enterpriseView{}
	for _, e := range rows {
		out = append(out, view(e))
	}
	reply(w, 200, out, err)
}
func (s *Service) createEnterpriseHTTP(w http.ResponseWriter, r *http.Request) {
	var d enterpriseBody
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	e, err := s.CreateEnterprise(r.Context(), requestToken(r), d.details())
	reply(w, 201, view(e), err)
}
func (s *Service) getEnterpriseHTTP(w http.ResponseWriter, r *http.Request) {
	id, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	e, err := s.GetEnterprise(r.Context(), requestToken(r), id)
	reply(w, 200, view(e), err)
}
func (s *Service) updateEnterpriseHTTP(w http.ResponseWriter, r *http.Request) {
	id, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	var d enterpriseBody
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	e, err := s.UpdateEnterprise(r.Context(), requestToken(r), id, d.details())
	reply(w, 200, view(e), err)
}
func (s *Service) enterpriseActivityHTTP(w http.ResponseWriter, r *http.Request) {
	id, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	var d activityBody
	if err := decode(w, r, &d); err != nil || d.IsActive == nil {
		writeError(w, ErrInvalid)
		return
	}
	e, err := s.SetEnterpriseActive(r.Context(), requestToken(r), id, *d.IsActive)
	reply(w, 200, view(e), err)
}
func (s *Service) permissionsHTTP(w http.ResponseWriter, r *http.Request) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	v, err := s.ListPermissions(r.Context(), requestToken(r), eid)
	reply(w, 200, v, err)
}
func (s *Service) rolesHTTP(w http.ResponseWriter, r *http.Request) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	l, o, err := pagination(r)
	if err != nil {
		writeError(w, err)
		return
	}
	v, err := s.ListRoles(r.Context(), requestToken(r), eid, l, o)
	reply(w, 200, v, err)
}
func (s *Service) createRoleHTTP(w http.ResponseWriter, r *http.Request) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	var d RoleDetails
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	v, err := s.CreateRole(r.Context(), requestToken(r), eid, d)
	reply(w, 201, v, err)
}
func (s *Service) updateRoleHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	var d RoleDetails
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	v, err := s.UpdateRole(r.Context(), requestToken(r), eid, id, d)
	reply(w, 200, v, err)
}
func (s *Service) deleteRoleHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	reply(w, 204, nil, s.DeleteRole(r.Context(), requestToken(r), eid, id))
}
func (s *Service) usersHTTP(w http.ResponseWriter, r *http.Request) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	l, o, err := pagination(r)
	if err != nil {
		writeError(w, err)
		return
	}
	v, err := s.ListUsers(r.Context(), requestToken(r), eid, l, o)
	reply(w, 200, v, err)
}
func (s *Service) createUserHTTP(w http.ResponseWriter, r *http.Request) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		writeError(w, err)
		return
	}
	var d CreateUserDetails
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	v, err := s.CreateUser(r.Context(), requestToken(r), eid, d)
	reply(w, 201, v, err)
}
func (s *Service) updateUserHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	var d UserDetails
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	v, err := s.UpdateUser(r.Context(), requestToken(r), eid, id, d)
	reply(w, 200, v, err)
}
func (s *Service) userActivityHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	var d activityBody
	if err := decode(w, r, &d); err != nil || d.IsActive == nil {
		writeError(w, ErrInvalid)
		return
	}
	reply(w, 204, nil, s.SetUserActive(r.Context(), requestToken(r), eid, id, *d.IsActive))
}
func (s *Service) resetPasswordHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	var d passwordBody
	if err := decode(w, r, &d); err != nil {
		writeError(w, err)
		return
	}
	reply(w, 204, nil, s.ResetPassword(r.Context(), requestToken(r), eid, id, d.Password))
}
func ids(r *http.Request) (uuid.UUID, uuid.UUID, error) {
	eid, err := idParam(r, "enterpriseId")
	if err != nil {
		return uuid.Nil, uuid.Nil, err
	}
	id, err := idParam(r, "id")
	return eid, id, err
}

func (s *Service) roleHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	v, err := s.GetRole(r.Context(), requestToken(r), eid, id)
	reply(w, 200, v, err)
}
func (s *Service) userHTTP(w http.ResponseWriter, r *http.Request) {
	eid, id, err := ids(r)
	if err != nil {
		writeError(w, err)
		return
	}
	v, err := s.GetUser(r.Context(), requestToken(r), eid, id)
	reply(w, 200, v, err)
}
