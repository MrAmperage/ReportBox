package authentication

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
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
	t.Setenv("AUTH_BOOTSTRAP_LOGIN", "System")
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
	sys, systemPrincipal, err := s.Login(ctx, "System", "system long test secret", "test", "test")
	if err != nil {
		t.Fatal(err)
	}
	if systemPrincipal.User.Login != "System" {
		t.Fatal("bootstrap changed the login case")
	}
	if _, _, e := s.Login(ctx, "system", "system long test secret", "test", "test"); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("accepted incorrect login case: %v", e)
	}
	// Repeated AutoMigrate over existing rows must preserve the exact index and credentials.
	if err = db.AutoMigrate(&User{}); err != nil {
		t.Fatal(err)
	}
	if !db.Migrator().HasIndex(&User{}, "idx_auth_users_login") || db.Migrator().HasIndex(&User{}, "auth_users_login_fold") {
		t.Fatal("unexpected login indexes after AutoMigrate")
	}
	var existing User
	if err = db.First(&existing, "id = ?", systemPrincipal.User.ID).Error; err != nil || existing.Login != "System" || existing.PasswordHash != systemPrincipal.User.PasswordHash {
		t.Fatal("AutoMigrate changed existing credentials")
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
	admin, err := s.CreateUser(ctx, sys, a.ID, CreateUserDetails{UserDetails: UserDetails{Login: "Admin.A"}, Password: "admin long test secret"})
	if err != nil {
		t.Fatal(err)
	}
	if admin.Login != "Admin.A" {
		t.Fatal("account creation changed the login case")
	}
	// Only the successful System administrator mutation produces the separate global notification.
	adminEventSeen := false
adminDrain:
	for {
		select {
		case ev := <-subscription.Events():
			if ev.Type == "enterprise.admin.changed" {
				var data entityChanged
				if ev.Scope.EnterpriseID != a.ID.String() || json.Unmarshal([]byte(ev.Data), &data) != nil || data.ID != admin.ID {
					t.Fatalf("wrong administrator notification: %+v", ev)
				}
				adminEventSeen = true
			}
		default:
			break adminDrain
		}
	}
	if !adminEventSeen {
		t.Fatal("missing administrator notification")
	}
	otherAdmin, e := s.CreateUser(ctx, sys, b.ID, CreateUserDetails{UserDetails: UserDetails{Login: "ADMIN.A"}, Password: "other test secret"})
	if e != nil || otherAdmin.ID == admin.ID || otherAdmin.Login != "ADMIN.A" {
		t.Fatalf("case-distinct account creation: %v", e)
	}
	if _, e := s.CreateUser(ctx, sys, b.ID, CreateUserDetails{UserDetails: UserDetails{Login: "Admin.A"}, Password: "duplicate test secret"}); !errors.Is(e, ErrConflict) {
		t.Fatalf("exact duplicate login accepted: %v", e)
	}
	otherToken, otherPrincipal, e := s.Login(ctx, "ADMIN.A", "other test secret", "test-other", "test")
	if e != nil || otherPrincipal.User.ID != otherAdmin.ID || !otherPrincipal.AllowsEnterprise(b.ID, "role.read") || otherPrincipal.AllowsEnterprise(a.ID, "role.read") {
		t.Fatalf("case-distinct account identity/scope: %v", e)
	}
	if _, _, e := s.Login(ctx, "ADMIN.A", "admin long test secret", "test-other", "test"); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("accepted password of case-distinct account: %v", e)
	}
	if _, e := s.UpdateUser(ctx, sys, b.ID, otherAdmin.ID, UserDetails{Login: "Admin.A"}); !errors.Is(e, ErrConflict) {
		t.Fatalf("update accepted exact duplicate: %v", e)
	}
	if _, e := s.Authenticate(ctx, otherToken); e != nil {
		t.Fatalf("failed update revoked distinct account session: %v", e)
	}
	if updated, e := s.UpdateUser(ctx, sys, b.ID, otherAdmin.ID, UserDetails{Login: "Admin.a"}); e != nil || updated.Login != "Admin.a" || updated.ID != otherAdmin.ID {
		t.Fatalf("update rejected case-distinct login: %v", e)
	}
	if _, updated, e := s.Login(ctx, "Admin.a", "other test secret", "test-other", "test"); e != nil || updated.User.ID != otherAdmin.ID {
		t.Fatalf("renamed case-distinct account login: %v", e)
	}
	if _, _, e := s.Login(ctx, "admin.a", "admin long test secret", "test", "test"); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("accepted incorrect administrator case: %v", e)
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
	if v, e := s.GetUser(ctx, sys, a.ID, admin.ID); e != nil || v.ID != admin.ID {
		t.Fatalf("System admin point read: %v", e)
	}
	if _, e := s.GetUser(ctx, sys, a.ID, u.ID); !errors.Is(e, ErrNotFound) {
		t.Fatalf("System read ordinary user: %v", e)
	}
	if _, e := s.GetUser(ctx, token, b.ID, otherAdmin.ID); !errors.Is(e, ErrForbidden) {
		t.Fatalf("cross tenant point read: %v", e)
	}
	if v, e := s.GetUser(ctx, token, a.ID, u.ID); e != nil || v.ID != u.ID {
		t.Fatalf("tenant point read: %v", e)
	}
	if v, e := s.GetRole(ctx, token, a.ID, role.ID); e != nil || v.ID != role.ID || len(v.Permissions) != 1 {
		t.Fatalf("role point read: %v", e)
	}
	if _, e := s.GetRole(ctx, sys, a.ID, role.ID); !errors.Is(e, ErrForbidden) {
		t.Fatalf("System role point read: %v", e)
	}
	if _, e := s.GetRole(ctx, token, b.ID, role.ID); !errors.Is(e, ErrForbidden) {
		t.Fatalf("cross tenant role read: %v", e)
	}
	// Tenant mutations must never emit a System administrator notification.
tenantDrain:
	for {
		select {
		case ev := <-subscription.Events():
			if ev.Type == "enterprise.admin.changed" {
				t.Fatalf("ordinary user leaked to System: %+v", ev)
			}
		default:
			break tenantDrain
		}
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

	// The server-side recovery API is available only through the local CLI.
	target, err := FindSystemAccount(ctx, db, "")
	if err != nil || target.ID != systemPrincipal.User.ID || target.Login != "System" {
		t.Fatalf("system recovery target: %v", err)
	}
	if _, e := FindSystemAccount(ctx, db, "system"); !errors.Is(e, ErrNotFound) {
		t.Fatalf("selector ignored case: %v", e)
	}
	if _, e := FindSystemAccount(ctx, db, admin.Login); !errors.Is(e, ErrNotFound) {
		t.Fatalf("selected tenant account: %v", e)
	}
	if e := ChangeSystemLogin(ctx, db, target, "Admin.A"); !errors.Is(e, ErrConflict) {
		t.Fatalf("rename accepted exact duplicate: %v", e)
	}
	if _, e := s.Authenticate(ctx, sys); e != nil {
		t.Fatalf("failed rename revoked session: %v", e)
	}
	if e := ChangeSystemLogin(ctx, db, target, "SYSTEM"); e != nil {
		t.Fatalf("case-only rename: %v", e)
	}
	if _, e := s.Authenticate(ctx, sys); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("rename did not revoke session: %v", e)
	}
	if _, _, e := s.Login(ctx, "System", "system long test secret", "recovery", "test"); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("old login still valid: %v", e)
	}
	if e := ChangeSystemLogin(ctx, db, target, "AnotherSystem"); !errors.Is(e, ErrSystemAccountChanged) {
		t.Fatalf("stale snapshot accepted: %v", e)
	}
	tokenAfterRename, renamed, err := s.Login(ctx, "SYSTEM", "system long test secret", "recovery", "test")
	if err != nil || renamed.User.ID != systemPrincipal.User.ID || renamed.Role.ID != systemPrincipal.Role.ID || !renamed.Has("enterprise.read") {
		t.Fatalf("rename changed identity or rights: %v", err)
	}
	target, err = FindSystemAccount(ctx, db, "SYSTEM")
	if err != nil {
		t.Fatal(err)
	}
	if e := ResetSystemPassword(ctx, db, target, "new test recovery secret"); e != nil {
		t.Fatalf("password recovery: %v", e)
	}
	if _, e := s.Authenticate(ctx, tokenAfterRename); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("reset did not revoke session: %v", e)
	}
	streamRequest := httptest.NewRequest("GET", "http://localhost/api/events", nil)
	streamRequest.AddCookie(&http.Cookie{Name: cookieName, Value: tokenAfterRename})
	if _, e := s.StreamPrincipal(ctx, streamRequest); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("revoked CLI session still authorizes SSE: %v", e)
	}
	if _, _, e := s.Login(ctx, "SYSTEM", "system long test secret", "recovery", "test"); !errors.Is(e, ErrUnauthorized) {
		t.Fatalf("old password accepted: %v", e)
	}
	_, recovered, err := s.Login(ctx, "SYSTEM", "new test recovery secret", "recovery", "test")
	if err != nil || recovered.User.ID != systemPrincipal.User.ID || recovered.Role.ID != systemPrincipal.Role.ID {
		t.Fatalf("new credentials: %v", err)
	}
	var untouched User
	if e := db.First(&untouched, "id = ?", admin.ID).Error; e != nil || untouched.Login != admin.Login || untouched.PasswordHash != admin.PasswordHash {
		t.Fatalf("recovery altered tenant account: %v", e)
	}
	// CLI can rename System to a case variant of a tenant account without affecting it.
	target, err = FindSystemAccount(ctx, db, "SYSTEM")
	if err != nil {
		t.Fatal(err)
	}
	if e := ChangeSystemLogin(ctx, db, target, "aDmIn.A"); e != nil {
		t.Fatalf("CLI rejected case-distinct login: %v", e)
	}
	newSystemToken, principal, e := s.Login(ctx, "aDmIn.A", "new test recovery secret", "recovery", "test")
	if e != nil || principal.User.ID != systemPrincipal.User.ID {
		t.Fatalf("CLI case-distinct rename identity: %v", e)
	}
	newAdminToken, principal, e := s.Login(ctx, "Admin.A", "admin long test secret", "test-other", "test")
	if e != nil || principal.User.ID != admin.ID {
		t.Fatalf("CLI rename affected tenant login: %v", e)
	}
	// Never select one of several global accounts implicitly, even for case variants.
	extra := User{ID: uuid.New(), Login: "ADMIn.A", RoleID: recovered.Role.ID, PasswordHash: recovered.User.PasswordHash, IsActive: true}
	if e := db.Create(&extra).Error; e != nil {
		t.Fatal(e)
	}
	if _, e := FindSystemAccount(ctx, db, ""); !errors.Is(e, ErrMultipleSystemAccounts) {
		t.Fatalf("ambiguous recovery accepted: %v", e)
	}
	if selected, e := FindSystemAccount(ctx, db, "ADMIn.A"); e != nil || selected.ID != extra.ID {
		t.Fatalf("explicit recovery target: %v", e)
	}
	if selected, e := FindSystemAccount(ctx, db, "aDmIn.A"); e != nil || selected.ID != systemPrincipal.User.ID {
		t.Fatalf("case-distinct recovery selector: %v", e)
	}
	// A complete dictionary must not truncate at the former 200-row maximum.
	// These synthetic fixtures live exclusively inside the disposable test schema.
	var orgs []enterprise.Enterprise
	var users []User
	var extraRoles []Role
	for i := 0; i < 205; i++ {
		key := fmt.Sprintf("bulk-%03d", i)
		orgs = append(orgs, enterprise.Enterprise{ID: uuid.New(), Name: key, Timezone: "UTC", IsActive: true})
		extraRoles = append(extraRoles, Role{ID: uuid.New(), EnterpriseID: &a.ID, Name: key, NameKey: key, Kind: kindCustom})
		users = append(users, User{ID: uuid.New(), EnterpriseID: &a.ID, RoleID: role.ID, Login: key, PasswordHash: admin.PasswordHash, IsActive: true})
	}
	if e := db.CreateInBatches(&orgs, 100).Error; e != nil {
		t.Fatal(e)
	}
	if e := db.CreateInBatches(&extraRoles, 100).Error; e != nil {
		t.Fatal(e)
	}
	if e := db.CreateInBatches(&users, 100).Error; e != nil {
		t.Fatal(e)
	}
	if rows, e := s.ListEnterprises(ctx, newSystemToken, enterprise.ListOptions{All: true}); e != nil || len(rows) < 205 {
		t.Fatalf("full enterprises: %d %v", len(rows), e)
	}
	if rows, e := s.ListUsers(ctx, newAdminToken, a.ID, -1, 0); e != nil || len(rows) < 205 {
		t.Fatalf("full users: %d %v", len(rows), e)
	}
	if rows, e := s.ListUsers(ctx, newSystemToken, a.ID, -1, 0); e != nil || len(rows) != 1 || rows[0].ID != admin.ID {
		t.Fatalf("System administrator scope: %d %v", len(rows), e)
	}
	if rows, e := s.ListRoles(ctx, newAdminToken, a.ID, -1, 0); e != nil || len(rows) < 205 {
		t.Fatalf("full roles: %d %v", len(rows), e)
	}

}
