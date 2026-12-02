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
	admins := create("administrators", "Администраторы", makeSchema("administrators"))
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
	expectEvents := func() {
		t.Helper()
		expected := map[string]bool{"schema.changed": true, "schema.organizations.changed": true}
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
	expectEvents()
	modified["title"] = "Последнее сохранение"
	update["schema"] = modified
	call(http.MethodPut, path, system, update, true, 200, &saved)
	expectEvents()
	sub.Close()
	item := nav.Item{ID: uuid.New(), Type: "schema", Title: "Пользователи", Icon: "team", Scope: "enterprise", Route: "users", Permissions: []string{"user.read"}, SchemaID: &users.ID}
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
	// Simulate the old storage format on this isolated test schema. The startup conversion
	// must keep UUIDs, names, linked schemas and timestamps, then import the old menu once.
	stop(app)
	app = nil
	for _, sql := range []string{"DELETE FROM workspace_navigation", "DELETE FROM schemas", "CREATE TABLE json_engine_schemas (id uuid PRIMARY KEY, code varchar(100) UNIQUE NOT NULL, revision bigint NOT NULL, schema jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)"} {
		if err := db.WithContext(ctx).Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}
	legacyAdmin, legacyOrg := uuid.New(), uuid.New()
	createdAt := time.Now().UTC().Truncate(time.Second).Add(-time.Hour)
	legacyInsert := func(id uuid.UUID, doc map[string]any) {
		source := doc["source"]
		delete(doc, "source")
		delete(doc, "type")
		raw, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		if err = db.WithContext(ctx).Exec("INSERT INTO json_engine_schemas (id,code,revision,schema,created_at,updated_at) VALUES (?,?,7,CAST(? AS jsonb),?,?)", id, source, string(raw), createdAt, createdAt).Error; err != nil {
			t.Fatal(err)
		}
	}
	legacyInsert(legacyAdmin, makeSchema("administrators"))
	oldDoc := makeSchema("organizations")
	oldDoc["profile"] = map[string]any{"tabs": []any{map[string]any{"blocks": []any{map[string]any{"kind": "relation", "relation": "administrators"}}}}}
	legacyInsert(legacyOrg, oldDoc)
	app = start()
	var converted j.Record
	call(http.MethodGet, base+"/"+legacyOrg.String(), system, nil, false, 200, &converted)
	if converted.ID != legacyOrg || converted.Name != oldDoc["title"] || doc(converted)["type"] != "dictionary" || doc(converted)["source"] != "organizations" || !converted.CreatedAt.Equal(createdAt) || !converted.UpdatedAt.Equal(createdAt) {
		t.Fatal("legacy conversion lost schema metadata")
	}
	if !strings.Contains(string(converted.Schema), legacyAdmin.String()) {
		t.Fatal("legacy link missing")
	}
	if db.Migrator().HasTable("json_engine_schemas") {
		t.Fatal("legacy table remains")
	}
	call(http.MethodGet, "/api/navigation/items", system, nil, false, 200, &menu)
	if len(menu) != 1 || menu[0].SchemaID == nil || *menu[0].SchemaID != legacyOrg {
		t.Fatal("legacy menu not imported")
	}

	// Also cover upgrades from the intermediate UUID/name schema table with configured menu.
	stop(app)
	app = nil
	if err := db.WithContext(ctx).Exec("ALTER TABLE schemas RENAME TO json_engine_schemas").Error; err != nil {
		t.Fatal(err)
	}
	if err := db.WithContext(ctx).AutoMigrate(&j.Record{}); err != nil {
		t.Fatal(err)
	}
	if err := db.WithContext(ctx).Exec(`UPDATE workspace_navigation SET items = items || CAST(? AS jsonb)`, `[ {"id":"`+uuid.NewString()+`","parentId":null,"type":"component","title":"Конструктор","icon":"setting","order":90,"scope":"global","permissions":["jsonengine.manage"],"route":"custom-designer","componentKey":"schema-designer"} ]`).Error; err != nil {
		t.Fatal(err)
	}
	app = start()
	call(http.MethodGet, base+"/"+legacyOrg.String(), system, nil, false, 200, &converted)
	if converted.ID != legacyOrg || !converted.CreatedAt.Equal(createdAt) {
		t.Fatal("intermediate table conversion lost UUID or timestamp")
	}
	call(http.MethodGet, "/api/navigation/items", system, nil, false, 200, &menu)
	if len(menu) != 2 {
		t.Fatal("existing menu was not preserved")
	}
	for _, item := range menu {
		if item.ComponentKey == "schema-designer" && (len(item.Permissions) != 1 || item.Permissions[0] != "schema.manage") {
			t.Fatal("old menu grant was not converted")
		}
	}

}
