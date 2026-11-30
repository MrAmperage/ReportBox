package authentication

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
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
	app := fx.New(fx.NopLogger, fx.Supply(&database.Database{ORM: db, SQL: pool}, slog.New(slog.NewTextHandler(io.Discard, nil))), enterprise.Module, Module,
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
	a, err := s.CreateEnterprise(ctx, sys, enterprise.Details{Name: "A", Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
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
	if _, err = s.CreateRole(ctx, token, a.ID, RoleDetails{Name: "bad", Permissions: []string{"enterprise.read"}}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("global escalation: %v", err)
	}
	role, err := s.CreateRole(ctx, token, a.ID, RoleDetails{Name: "Dispatcher", Permissions: []string{"user.read"}})
	if err != nil {
		t.Fatal(err)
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
	if _, err = s.SetEnterpriseActive(ctx, sys, a.ID, false); err != nil {
		t.Fatal(err)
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
