package schemas_test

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
	nav "github.com/MrAmperage/ReportBox/backend/internal/modules/navigation"
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/schemas"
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
	schema := "schemas_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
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
	if err := db.WithContext(ctx).AutoMigrate(&enterprise.Enterprise{}, &authentication.Role{}, &authentication.Permission{}, &authentication.RolePermission{}, &authentication.User{}, &authentication.Session{}, &j.Record{}, &nav.Record{}); err != nil {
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
			events.Module, enterprise.Module, authentication.Module, j.Module, fx.Provide(j.NewNavigationSchemas), nav.Module,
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

	call := func(method, path, token string, body any, csrf bool, status int, out any, expected ...string) {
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
		if len(expected) > 0 {
			req.Header.Set("X-ReportBox-Context", expected[0])
		}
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
	const base = "/api/schemas"
	var list []j.Record
	call(http.MethodGet, base, system, nil, false, 200, &list)
	if len(list) != 0 {
		t.Fatal("fresh install generated schemas")
	}
	var menu []nav.Item
	call(http.MethodGet, "/api/navigation/items", system, nil, false, 200, &menu)
	if len(menu) != 0 {
		t.Fatal("fresh menu must be empty")
	}
	makeSchema := func(source string) map[string]any {
		return map[string]any{"source": source, "type": "custom-client-type", "title": source, "custom": map[string]any{"arbitrary": true, "number": json.Number("9007199254740993")}}
	}
	doc := func(v j.Record) map[string]any {
		t.Helper()
		var result map[string]any
		dec := json.NewDecoder(bytes.NewReader(v.Schema))
		dec.UseNumber()
		if err := dec.Decode(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	create := func(source, name string, schema map[string]any) j.Record {
		t.Helper()
		var v j.Record
		call(http.MethodPost, base, system, map[string]any{"name": name, "schema": schema}, true, 200, &v)
		if v.ID == uuid.Nil || doc(v)["source"] != source || v.Name != name {
			t.Fatal("invalid created schema")
		}
		return v
	}
	adminSchema := makeSchema("users")
	adminSchema["scope"] = "organization"
	admins := create("users", "Администраторы", adminSchema)
	orgSchema := makeSchema("organizations")
	orgSchema["nested"] = []any{map[string]any{"schemaId": admins.ID}}
	initial := create("organizations", "Основной справочник", orgSchema)
	users := create("users", "Пользователи", makeSchema("users"))
	another := create("users", "Пользователи", makeSchema("users"))
	if users.ID == another.ID {
		t.Fatal("source cannot have multiple schemas")
	}
	path := base + "/" + initial.ID.String()
	usersPath := base + "/" + users.ID.String()
	call(http.MethodGet, base, "", nil, false, 401, nil)
	call(http.MethodGet, base, adminToken, nil, false, 403, nil)
	call(http.MethodGet, path, adminToken, nil, false, 403, nil)
	call(http.MethodGet, usersPath, adminToken, nil, false, 200, nil)
	adminPath := base + "/" + admins.ID.String()
	call(http.MethodGet, adminPath, adminToken, nil, false, 403, nil)
	call(http.MethodGet, adminPath, system, nil, false, 200, nil)
	call(http.MethodPut, adminPath, system, map[string]any{"name": "X", "schema": makeSchema("users")}, true, 400, nil)
	call(http.MethodPut, usersPath, system, map[string]any{"name": "X", "schema": adminSchema}, true, 400, nil)
	call(http.MethodGet, usersPath, deniedToken, nil, false, 403, nil)
	call(http.MethodPost, base, adminToken, map[string]any{"name": "X", "schema": makeSchema("users")}, true, 403, nil)
	call(http.MethodDelete, base+"/"+admins.ID.String(), system, nil, true, 409, nil)
	for _, invalidDoc := range []map[string]any{
		{"source": "organizations", "schemaId": uuid.New()},
		{"source": "organizations", "schemaId": users.ID},
		{"source": "organizations", "schemaId": initial.ID},
		{"source": "users"},
	} {
		call(http.MethodPut, path, system, map[string]any{"name": "X", "schema": invalidDoc}, true, 400, nil)
	}
	modified := doc(initial)
	modified["title"] = "Изменённый справочник"
	update := map[string]any{"name": "Новое имя", "schema": modified}
	sub, err := bus.Subscribe(16, func(e events.Event) bool { return strings.HasPrefix(e.Type, "schema.") })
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
	expectEvents := func(id uuid.UUID, readerEvent string) {
		t.Helper()
		expected := map[string]bool{"schema.changed": true, readerEvent: true}
		for len(expected) > 0 {
			select {
			case e := <-sub.Events():
				var payload struct {
					ID uuid.UUID `json:"id"`
				}
				if !expected[e.Type] || e.Scope != (events.Scope{}) || json.Unmarshal([]byte(e.Data), &payload) != nil || payload.ID != id {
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
	invalid := makeSchema("missing")
	call(http.MethodPut, path, system, map[string]any{"name": "X", "schema": invalid}, true, 400, nil)
	call(http.MethodPut, path, system, map[string]any{"name": "X", "schema": map[string]any{"title": "bad", "script": "x"}}, true, 400, nil)
	noEvent()
	var saved j.Record
	call(http.MethodPut, path, system, update, true, 200, &saved)
	if saved.Name != "Новое имя" || doc(saved)["title"] != modified["title"] {
		t.Fatal("update failed")
	}
	if doc(saved)["custom"].(map[string]any)["number"] != json.Number("9007199254740993") {
		t.Fatal("opaque number lost precision")
	}
	expectEvents(initial.ID, "schema.organizations.changed")
	modified["title"] = "Последнее сохранение"
	update["schema"] = modified
	call(http.MethodPut, path, system, update, true, 200, &saved)
	expectEvents(initial.ID, "schema.organizations.changed")
	call(http.MethodPut, adminPath, system, map[string]any{"name": admins.Name, "schema": adminSchema}, true, 200, nil)
	expectEvents(admins.ID, "schema.users.organization.changed")
	call(http.MethodPut, usersPath, system, map[string]any{"name": users.Name, "schema": makeSchema("users")}, true, 200, nil)
	expectEvents(users.ID, "schema.users.changed")
	sub.Close()
	item := nav.Item{ID: uuid.New(), Type: "schema", Title: "Пользователи", Icon: "team", Scope: "enterprise", Route: "users", Permissions: []string{"user.read"}, SchemaID: &users.ID}
	relatedItem := item
	relatedItem.SchemaID = &admins.ID
	relatedItem.Scope = "global"
	relatedItem.Permissions = []string{"enterprise.admin.manage"}
	call(http.MethodPut, "/api/navigation/config", system, []nav.Item{relatedItem}, true, 400, nil)
	call(http.MethodPut, "/api/navigation/config", adminToken, []nav.Item{item}, true, 403, nil)
	call(http.MethodPut, "/api/navigation/config", system, []nav.Item{item}, true, 200, nil)
	call(http.MethodGet, "/api/navigation/items", adminToken, nil, false, 200, &menu)
	if len(menu) != 1 || menu[0].ID != item.ID {
		t.Fatal("missing allowed menu")
	}
	call(http.MethodGet, "/api/navigation/items", deniedToken, nil, false, 200, &menu)
	if len(menu) != 0 {
		t.Fatal("menu access leaked")
	}
	// A source removed from the registry must not break navigation for other sources.
	stale := j.Record{ID: uuid.New(), Name: "Removed source", Schema: json.RawMessage(`{"source":"removed_source"}`)}
	if err := db.Create(&stale).Error; err != nil {
		t.Fatal(err)
	}
	staleItem := item
	staleItem.ID, staleItem.Route, staleItem.SchemaID = uuid.New(), "removed-source", &stale.ID
	call(http.MethodGet, "/api/navigation/items", adminToken, nil, false, 200, &menu)
	if len(menu) != 1 || menu[0].ID != item.ID {
		t.Fatal("unreferenced stale schema blocked menu")
	}
	call(http.MethodPut, "/api/navigation/config", system, []nav.Item{item, staleItem}, true, 400, nil)
	// Simulate a previously valid persisted configuration after a source was removed.
	staleMenu := nav.Record{ID: uuid.MustParse("00000000-0000-0000-0000-000000000001"), Items: []nav.Item{item, staleItem}}
	if err := db.Model(&staleMenu).Select("Items", "UpdatedAt").Updates(&staleMenu).Error; err != nil {
		t.Fatal(err)
	}
	call(http.MethodGet, "/api/navigation/items", adminToken, nil, false, 200, &menu)
	if len(menu) != 1 || menu[0].ID != item.ID {
		t.Fatal("stale referenced schema blocked or leaked into menu")
	}
	call(http.MethodPut, "/api/navigation/config", system, []nav.Item{item}, true, 200, nil)
	if err := db.Delete(&stale).Error; err != nil {
		t.Fatal(err)
	}
	// Context is persisted on the account and scoped per authenticated session.
	const contextPath = "/api/auth/organization-context"
	orgB, err := auth.CreateEnterprise(ctx, system, enterprise.Details{Name: "B", Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	otherSystem, original, err := auth.Login(ctx, "System", "system long test secret", "test-other-system", "test")
	if err != nil {
		t.Fatal(err)
	}
	var options []authentication.OrganizationContextOption
	call(http.MethodGet, contextPath, system, nil, false, 200, &options, "system")
	if len(options) != 2 {
		t.Fatal("missing active organizations")
	}
	selectOrg := func(id *uuid.UUID) map[string]any { return map[string]any{"enterpriseId": id} }
	call(http.MethodGet, contextPath, adminToken, nil, false, 403, nil)
	call(http.MethodPut, contextPath, adminToken, selectOrg(&orgB.ID), true, 403, nil)
	call(http.MethodPut, contextPath, system, selectOrg(&org.ID), false, 403, nil)
	call(http.MethodPut, contextPath, system, map[string]any{}, true, 400, nil)
	missing := uuid.New()
	call(http.MethodPut, contextPath, system, selectOrg(&missing), true, 403, nil)
	watch := func(key string) (<-chan struct{}, func()) {
		req := httptest.NewRequest(http.MethodGet, "http://reportbox.test/api/events?context="+key, nil)
		req.AddCookie(&http.Cookie{Name: "reportbox_session", Value: system})
		_, done, stop, err := auth.WatchRequest(ctx, req)
		if err != nil {
			t.Fatal(err)
		}
		return done, stop
	}
	assertClosed := func(done <-chan struct{}) {
		t.Helper()
		select {
		case <-done:
		default:
			t.Fatal("old SSE stream still authorized")
		}
	}
	globalDone, stopGlobal := watch("system")
	defer stopGlobal()
	var selected authentication.Principal
	call(http.MethodPut, contextPath, system, selectOrg(&org.ID), true, 200, &selected, "system")
	assertClosed(globalDone)
	if selected.User.ID != original.User.ID || selected.User.EnterpriseID != nil || selected.Role.ID != original.Role.ID || selected.ActiveEnterpriseID == nil || *selected.ActiveEnterpriseID != org.ID {
		t.Fatal("account identity or selected scope changed incorrectly")
	}
	actual, err := auth.Authenticate(ctx, system)
	if err != nil || !actual.Has("user.read") || actual.Has("schema.manage") {
		t.Fatal("incorrect effective rights", err)
	}
	currentOther, err := auth.Authenticate(ctx, otherSystem)
	if err != nil || !currentOther.IsGlobal() {
		t.Fatal("other session context unexpectedly changed", err)
	}
	_, restored, err := auth.Login(ctx, "System", "system long test secret", "test-restored-system", "test")
	if err != nil || restored.ActiveEnterpriseID == nil || *restored.ActiveEnterpriseID != org.ID {
		t.Fatal("login did not restore saved selection", err)
	}
	keyA, keyB := org.ID.String(), orgB.ID.String()
	call(http.MethodGet, base, system, nil, false, 403, nil, keyA)
	call(http.MethodGet, path, system, nil, false, 403, nil, keyA)
	call(http.MethodGet, adminPath, system, nil, false, 403, nil, keyA)
	call(http.MethodGet, usersPath, system, nil, false, 200, nil, keyA)
	call(http.MethodGet, usersPath, system, nil, false, 409, nil, "system")
	call(http.MethodGet, usersPath, system, nil, false, 409, nil)
	call(http.MethodGet, "/api/enterprises", system, nil, false, 403, nil, keyA)
	call(http.MethodGet, "/api/enterprises/"+keyA+"/users", system, nil, false, 200, nil, keyA)
	call(http.MethodGet, "/api/enterprises/"+keyB+"/users", system, nil, false, 403, nil, keyA)
	call(http.MethodGet, "/api/navigation/config", system, nil, false, 403, nil, keyA)
	call(http.MethodGet, "/api/navigation/items", system, nil, false, 200, &menu, keyA)
	if len(menu) != 1 || menu[0].ID != item.ID {
		t.Fatal("selected System does not see tenant menu")
	}
	aDone, stopA := watch(keyA)
	defer stopA()
	call(http.MethodPut, contextPath, system, selectOrg(&orgB.ID), true, 200, &selected, keyA)
	assertClosed(aDone)
	call(http.MethodGet, usersPath, system, nil, false, 409, nil, keyA)
	call(http.MethodGet, "/api/enterprises/"+keyA+"/users", system, nil, false, 403, nil, keyB)
	bDone, stopB := watch(keyB)
	defer stopB()
	if _, err := auth.SetEnterpriseActive(ctx, otherSystem, orgB.ID, false); err != nil {
		t.Fatal(err)
	}
	assertClosed(bDone)
	actual, err = auth.Authenticate(ctx, system)
	if err != nil || !actual.IsGlobal() {
		t.Fatal("disabled organization did not reset context", err)
	}
	_, restored, err = auth.Login(ctx, "System", "system long test secret", "test-after-disable", "test")
	if err != nil || !restored.IsGlobal() {
		t.Fatal("disabled organization remained saved", err)
	}
	call(http.MethodPut, contextPath, system, selectOrg(&orgB.ID), true, 403, nil, "system")
	call(http.MethodPut, contextPath, system, selectOrg(&org.ID), true, 200, nil, "system")
	call(http.MethodPut, contextPath, system, selectOrg(nil), true, 200, &selected, keyA)
	if selected.ActiveEnterpriseID != nil {
		t.Fatal("global selection not saved")
	}
	call(http.MethodDelete, usersPath, system, nil, true, 409, nil)
	call(http.MethodDelete, base+"/"+another.ID.String(), system, nil, true, 200, nil)
	stop(app)
	app = nil
	app = start()
	var fetched j.Record
	call(http.MethodGet, path, system, nil, false, 200, &fetched)
	if fetched.ID != initial.ID || doc(fetched)["title"] != modified["title"] || fetched.Name != "Новое имя" {
		t.Fatal("restart replaced saved schema")
	}
	call(http.MethodGet, "/api/navigation/items", adminToken, nil, false, 200, &menu)
	if len(menu) != 1 || menu[0].ID != item.ID {
		t.Fatal("restart replaced menu")
	}
	call(http.MethodPut, "/api/navigation/config", system, []nav.Item{}, true, 200, nil)
	call(http.MethodDelete, usersPath, system, nil, true, 200, nil)
	call(http.MethodGet, usersPath, adminToken, nil, false, 404, nil)
	// An intentionally empty menu remains empty across a restart, even if schemas exist.
	stop(app)
	app = nil
	app = start()
	call(http.MethodGet, "/api/navigation/config", system, nil, false, 200, &menu)
	if len(menu) != 0 {
		t.Fatal("restart repopulated empty menu")
	}
	// A missing configuration record initializes to an empty menu, not inferred schema sections.
	stop(app)
	app = nil
	if err := db.WithContext(ctx).Where("1 = 1").Delete(&nav.Record{}).Error; err != nil {
		t.Fatal(err)
	}
	app = start()
	call(http.MethodGet, "/api/navigation/config", system, nil, false, 200, &menu)
	if menu == nil || len(menu) != 0 {
		t.Fatal("new menu configuration must be an empty array")
	}
	call(http.MethodGet, path, system, nil, false, 200, &fetched)
	if fetched.ID != initial.ID || fetched.Name != "Новое имя" || doc(fetched)["title"] != modified["title"] {
		t.Fatal("initializing menu modified existing schema")
	}
}
