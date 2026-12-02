package jsonengine_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine/accounts"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine/organizations"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/httpserver"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"go.uber.org/fx"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlog "gorm.io/gorm/logger"
)

// Only the explicitly configured disposable test database is used. Each test
// owns its randomly named schema; it never drops tables in another schema.
func TestPostgresSchemaLifecycle(t *testing.T) {
	dsn := os.Getenv("AUTH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a disposable PostgreSQL database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: gormlog.Default.LogMode(gormlog.Silent)})
	if err != nil {
		t.Fatal("connect test database failed")
	}
	pool, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pool.SetMaxOpenConns(1)
	pool.SetMaxIdleConns(1)
	pool.SetConnMaxLifetime(0)
	schema := "jsonengine_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if err := db.WithContext(ctx).Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		if err := db.WithContext(cleanup).Exec("DROP SCHEMA " + schema + " CASCADE").Error; err != nil {
			t.Error(err)
		}
	}()
	if err := db.WithContext(ctx).Exec("SET search_path TO " + schema).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.WithContext(ctx).AutoMigrate(&enterprise.Enterprise{}, &authentication.Role{}, &authentication.Permission{}, &authentication.RolePermission{}, &authentication.User{}, &authentication.Session{}, &j.Record{}); err != nil {
		t.Fatal(err)
	}
	t.Setenv("AUTH_BOOTSTRAP_LOGIN", "System")
	t.Setenv("AUTH_BOOTSTRAP_PASSWORD", "system long test secret")
	t.Setenv("AUTH_COOKIE_SECURE", "false")

	var auth *authentication.Service
	var bus *events.Bus
	var router *chi.Mux
	start := func() *fx.App {
		router = chi.NewRouter()
		app := fx.New(fx.NopLogger,
			fx.Supply(&database.Database{ORM: db, SQL: pool}, slog.New(slog.NewTextHandler(io.Discard, nil))),
			events.Module, enterprise.Module, authentication.Module, j.Module, accounts.Module, organizations.Module,
			fx.Populate(&auth, &bus),
			fx.Invoke(func(routes httpserver.RouteParams) {
				for _, route := range routes.Routes {
					route.Register(router)
				}
			}),
		)
		if err := app.Start(ctx); err != nil {
			t.Fatal(err)
		}
		return app
	}
	stop := func(app *fx.App) {
		stopCtx, done := context.WithTimeout(context.Background(), 10*time.Second)
		defer done()
		if err := app.Stop(stopCtx); err != nil {
			t.Error(err)
		}
	}
	app := start()
	defer func() {
		if app != nil {
			stop(app)
		}
	}()
	system, _, err := auth.Login(ctx, "System", "system long test secret", "test-system", "test")
	if err != nil {
		t.Fatal(err)
	}
	org, err := auth.CreateEnterprise(ctx, system, enterprise.Details{Name: "A", Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	admin, err := auth.CreateUser(ctx, system, org.ID, authentication.CreateUserDetails{UserDetails: authentication.UserDetails{Login: "Admin.A"}, Password: "admin long test secret"})
	if err != nil {
		t.Fatal(err)
	}
	adminToken, _, err := auth.Login(ctx, admin.Login, "admin long test secret", "test-admin", "test")
	if err != nil {
		t.Fatal(err)
	}
	role, err := auth.CreateRole(ctx, adminToken, org.ID, authentication.RoleDetails{Name: "No grants", Permissions: []string{}})
	if err != nil {
		t.Fatal(err)
	}
	user, err := auth.CreateUser(ctx, adminToken, org.ID, authentication.CreateUserDetails{UserDetails: authentication.UserDetails{Login: "Reader.A", RoleID: role.ID}, Password: "reader long test secret"})
	if err != nil {
		t.Fatal(err)
	}
	deniedToken, _, err := auth.Login(ctx, user.Login, "reader long test secret", "test-reader", "test")
	if err != nil {
		t.Fatal(err)
	}

	call := func(method, path, token string, body any, csrf bool, status int, out any) {
		t.Helper()
		var payload []byte
		if body != nil {
			var err error
			payload, err = json.Marshal(body)
			if err != nil {
				t.Fatal(err)
			}
		}
		req := httptest.NewRequest(method, "http://reportbox.test"+path, bytes.NewReader(payload)).WithContext(ctx)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if csrf {
			req.Header.Set("X-ReportBox-CSRF", "1")
			req.Header.Set("Origin", "http://reportbox.test")
		}
		if token != "" {
			req.AddCookie(&http.Cookie{Name: "reportbox_session", Value: token})
		}
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != status {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path, rr.Code, status, rr.Body.String())
		}
		if out != nil {
			if err := json.Unmarshal(rr.Body.Bytes(), out); err != nil {
				t.Fatal(err)
			}
		}
	}
	const base = "/api/json-engine/schemas"
	var list []j.View
	call(http.MethodGet, base, system, nil, false, 200, &list)
	if len(list) != 4 {
		t.Fatalf("expected four registered schemas, got %d", len(list))
	}
	for _, v := range list {
		if v.Revision != 1 || v.ID == uuid.Nil {
			t.Fatalf("invalid initial record: %s", v.Code)
		}
	}
	var initial j.View
	call(http.MethodGet, base+"/by-code/organizations", system, nil, false, 200, &initial)
	path := base + "/" + initial.ID.String()
	call(http.MethodGet, base, "", nil, false, 401, nil)
	call(http.MethodGet, base, adminToken, nil, false, 403, nil)
	call(http.MethodGet, path, adminToken, nil, false, 403, nil)
	call(http.MethodGet, base+"/by-code/users", adminToken, nil, false, 200, nil)
	call(http.MethodGet, base+"/by-code/users", deniedToken, nil, false, 403, nil)
	call(http.MethodGet, base+"/by-code/missing", system, nil, false, 404, nil)
	modified := initial.Schema
	modified.Title = "Изменённый справочник"
	update := map[string]any{"revision": initial.Revision, "schema": modified}
	sub, err := bus.Subscribe(16, func(e events.Event) bool { return strings.HasPrefix(e.Type, "jsonengine.schema.") })
	if err != nil {
		t.Fatal(err)
	}
	defer sub.Close()
	noEvent := func() {
		t.Helper()
		select {
		case e := <-sub.Events():
			t.Fatalf("unexpected event %s", e.Type)
		default:
		}
	}
	expectEvents := func() {
		t.Helper()
		expected := map[string]bool{"jsonengine.schema.updated": true, "jsonengine.schema.organizations.updated": true}
		for len(expected) > 0 {
			select {
			case e := <-sub.Events():
				var payload struct {
					ID uuid.UUID `json:"id"`
				}
				if !expected[e.Type] || e.Scope != (events.Scope{}) || json.Unmarshal([]byte(e.Data), &payload) != nil || payload.ID != initial.ID {
					t.Fatalf("unexpected event: %+v", e)
				}
				delete(expected, e.Type)
			default:
				t.Fatal("missing post-commit event")
			}
		}
		noEvent()
	}
	call(http.MethodPut, path, system, update, false, 403, nil)
	call(http.MethodPut, path, adminToken, update, true, 403, nil)
	invalid := modified
	invalid.Title = ""
	call(http.MethodPut, path, system, map[string]any{"revision": initial.Revision, "schema": invalid}, true, 400, nil)
	call(http.MethodPut, path, system, map[string]any{"revision": initial.Revision, "schema": map[string]any{"title": "bad", "script": "x"}}, true, 400, nil)
	noEvent()
	var saved j.View
	call(http.MethodPut, path, system, update, true, 200, &saved)
	if saved.Revision != 2 || saved.Schema.Title != modified.Title {
		t.Fatal("schema update did not persist")
	}
	expectEvents()
	call(http.MethodPut, path, system, update, true, 409, nil)
	call(http.MethodPost, path+"/reset", system, map[string]any{"revision": 1}, true, 409, nil)
	noEvent()
	var fetched j.View
	call(http.MethodGet, path, system, nil, false, 200, &fetched)
	if fetched.Revision != 2 || fetched.Schema.Title != modified.Title {
		t.Fatal("conflicting request modified schema")
	}

	// Restart over the same database. Bootstrap must not overwrite saved UI settings.
	sub.Close()
	stop(app)
	app = nil
	app = start()
	call(http.MethodGet, path, system, nil, false, 200, &fetched)
	if fetched.Revision != 2 || fetched.Schema.Title != modified.Title || fetched.ID != initial.ID {
		t.Fatal("restart replaced saved schema")
	}
	sub, err = bus.Subscribe(16, func(e events.Event) bool { return strings.HasPrefix(e.Type, "jsonengine.schema.") })
	if err != nil {
		t.Fatal(err)
	}
	defer sub.Close()
	var reset j.View
	call(http.MethodPost, path+"/reset", system, map[string]any{"revision": 2}, true, 200, &reset)
	if reset.Revision != 3 || reset.ID != initial.ID || reset.Schema.Title != initial.Schema.Title {
		t.Fatal("reset did not restore default")
	}
	expectEvents()
}
