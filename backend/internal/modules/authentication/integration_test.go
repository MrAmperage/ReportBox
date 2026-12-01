package authentication

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
	"go.uber.org/fx"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlog "gorm.io/gorm/logger"
)

// Explicit opt-in. Creates and removes only a randomly named test schema.
func TestPostgresLifecycle(t *testing.T) {
	dsn := os.Getenv("AUTH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a disposable test PostgreSQL database")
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
	schema := "auth_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if err = db.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DROP SCHEMA " + schema + " CASCADE")
	if err = db.Exec("SET search_path TO " + schema).Error; err != nil {
		t.Fatal(err)
	}
	if err = db.AutoMigrate(&enterprise.Enterprise{}, &Role{}, &Permission{}, &RolePermission{}, &User{}, &Session{}); err != nil {
		t.Fatal(err)
	}
	t.Setenv("AUTH_BOOTSTRAP_LOGIN", "system")
	t.Setenv("AUTH_BOOTSTRAP_PASSWORD", "system long test secret")
	t.Setenv("AUTH_COOKIE_SECURE", "false")
	var s *Service
	app := fx.New(fx.NopLogger, fx.Supply(&database.Database{ORM: db, SQL: pool}, slog.New(slog.NewTextHandler(io.Discard, nil))), enterprise.Module, events.Module, Module,
		fx.Provide(fx.Annotate(func() []Definition {
			return []Definition{
				{Code: "test.tenant.denied", Name: "Tenant not granted by default"},
				{Code: "test.tenant.allowed", Name: "Tenant granted by default", DefaultAdministrator: true},
				{Code: "test.global.denied", Name: "Global not granted by default", Global: true},
				{Code: "test.global.allowed", Name: "Global granted by default", Global: true, DefaultSystem: true},
			}
		}, fx.ResultTags(`group:"auth_permissions,flatten"`))), fx.Populate(&s))
	if err = app.Start(ctx); err != nil {
		t.Fatal(err)
	}
	defer func() {
		c, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		if e := app.Stop(c); e != nil {
			t.Error(e)
		}
	}()
	sys, systemPrincipal, err := s.Login(ctx, "system", "system long test secret", "test", "test")
	if err != nil {
		t.Fatal(err)
	}
	if !systemPrincipal.Has("test.global.allowed") || systemPrincipal.Has("test.global.denied") || systemPrincipal.Has("test.tenant.allowed") {
		t.Fatal("system default permission policy")
	}
	subscription, err := s.events.Subscribe(32, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer subscription.Close()
	a, err := s.CreateEnterprise(ctx, sys, enterprise.Details{Name: "A", Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-subscription.Events():
		var data entityChanged
		if e.Type != "enterprise.created" || e.Scope.EnterpriseID != "" || json.Unmarshal([]byte(e.Data), &data) != nil || data.ID != a.ID {
			t.Fatalf("wrong enterprise event: %+v", e)
		}
	default:
		t.Fatal("missing post-commit event")
	}
	b, err := s.CreateEnterprise(ctx, sys, enterprise.Details{Name: "B", Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	admin, err := s.CreateUser(ctx, sys, a.ID, CreateUserDetails{UserDetails: UserDetails{Login: "admin.a"}, Password: "admin long test secret"})
	if err != nil {
		t.Fatal(err)
	}
	token, p, err := s.Login(ctx, admin.Login, "admin long test secret", "test", "test")
	if err != nil || !p.AllowsEnterprise(a.ID, "role.create") {
		t.Fatalf("admin login: %v", err)
	}
	if !p.Has("test.tenant.allowed") || p.Has("test.tenant.denied") || p.Has("test.global.allowed") || p.Has("test.global.denied") {
		t.Fatal("administrator default permission policy")
	}
	var rawCodes []string
	if err := db.Model(&Permission{}).Joins("JOIN auth_role_permissions rp ON rp.permission_id = auth_permissions.id").Where("rp.role_id = ?", p.Role.ID).Pluck("auth_permissions.code", &rawCodes).Error; err != nil {
		t.Fatal(err)
	}
	for _, code := range rawCodes {
		if code == "test.tenant.denied" || strings.HasPrefix(code, "test.global.") || strings.HasPrefix(code, "enterprise.") {
			t.Fatalf("unexpected persisted administrator grant: %s", code)
		}
	}
	if _, err = s.ListRoles(ctx, token, b.ID, 50, 0); !errors.Is(err, ErrForbidden) {
		t.Fatalf("cross tenant: %v", err)
	}
	// Drain already published notifications, then verify a rejected mutation emits nothing.
drain:
	for {
		select {
		case <-subscription.Events():
		default:
			break drain
		}
	}
	if _, err = s.CreateRole(ctx, token, a.ID, RoleDetails{Name: "bad", Permissions: []string{"enterprise.read"}}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("global escalation: %v", err)
	}
	select {
	case e := <-subscription.Events():
		t.Fatalf("failed mutation published %+v", e)
	default:
	}
	role, err := s.CreateRole(ctx, token, a.ID, RoleDetails{Name: "Dispatcher", Permissions: []string{"user.read"}})
	if err != nil {
		t.Fatal(err)
	}
	// Batch listing preserves sorted role order, separate grants, and empty arrays.
	emptyRole, err := s.CreateRole(ctx, token, a.ID, RoleDetails{Name: "Empty"})
	if err != nil {
		t.Fatal(err)
	}
	roles, err := s.ListRoles(ctx, token, a.ID, 50, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(roles) != 3 || roles[0].Kind != kindAdministrator || roles[1].ID != role.ID || roles[2].ID != emptyRole.ID {
		t.Fatalf("unexpected role order/scope: %+v", roles)
	}
	if len(roles[1].Permissions) != 1 || roles[1].Permissions[0] != "user.read" || roles[2].Permissions == nil || len(roles[2].Permissions) != 0 {
		t.Fatalf("incorrect grouped permissions: %+v", roles)
	}
	if len(roles[0].Permissions) == 0 {
		t.Fatal("administrator grants missing")
	}
	page, err := s.ListRoles(ctx, token, a.ID, 1, 1)
	if err != nil || len(page) != 1 || page[0].ID != role.ID {
		t.Fatalf("role pagination: %+v, %v", page, err)
	}
	page, err = s.ListRoles(ctx, token, a.ID, 1, 100)
	if err != nil || page == nil || len(page) != 0 {
		t.Fatalf("empty page: %+v, %v", page, err)
	}
	u, err := s.CreateUser(ctx, token, a.ID, CreateUserDetails{UserDetails: UserDetails{Login: "dispatch.a", RoleID: role.ID}, Password: "dispatch long test secret"})
	if err != nil {
		t.Fatal(err)
	}
	ut, _, err := s.Login(ctx, u.Login, "dispatch long test secret", "test", "test")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.DeleteRole(ctx, token, a.ID, role.ID); !errors.Is(err, ErrConflict) {
		t.Fatalf("assigned role deletion: %v", err)
	}
	request := httptest.NewRequest("GET", "http://localhost/api/events", nil)
	request.AddCookie(&http.Cookie{Name: cookieName, Value: ut})
	_, invalidated, unwatch, err := s.WatchRequest(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	defer unwatch()
	if _, err = s.UpdateRole(ctx, token, a.ID, role.ID, RoleDetails{Name: "Dispatcher", Permissions: []string{}}); err != nil {
		t.Fatal(err)
	}
	select {
	case <-invalidated:
	default:
		t.Fatal("role change did not invalidate access")
	}
	_, invalidatedAgain, unwatchAgain, err := s.WatchRequest(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	defer unwatchAgain()
	if _, err = s.SetEnterpriseActive(ctx, sys, a.ID, false); err != nil {
		t.Fatal(err)
	}
	select {
	case <-invalidatedAgain:
	default:
		t.Fatal("enterprise deactivation did not invalidate access")
	}
	if _, err = s.SetEnterpriseActive(ctx, sys, a.ID, true); err != nil {
		t.Fatal(err)
	}
	for _, v := range []string{token, ut} {
		if _, err = s.Authenticate(ctx, v); !errors.Is(err, ErrUnauthorized) {
			t.Fatalf("revoked session resurrected: %v", err)
		}
	}
}
