package authentication

import (
	"encoding/json"
	"errors"
	"gorm.io/gorm/schema"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
)

func TestPassword(t *testing.T) {
	const password = "1234"
	a, e := hashPassword(password)
	if e != nil {
		t.Fatal(e)
	}
	b, e := hashPassword(password)
	if e != nil || a == b || !verifyPassword(password, a) || verifyPassword("incorrect", a) || verifyPassword(password, "$argon2id$v=19$m=999999999,t=3,p=1$invalid") {
		t.Fatal("password hashing contract")
	}
	if _, e := hashPassword("abc"); e == nil {
		t.Fatal("accepted short password")
	}
}
func TestToken(t *testing.T) {
	a, h, e := newToken()
	if e != nil || len(a) != 43 || len(h) != 64 || h != tokenHash(a) || tokenHash(a+"=") != "" || tokenHash("abc") != "" {
		t.Fatal("token contract")
	}
}
func TestScopeAndGrants(t *testing.T) {
	id, other := uuid.New(), uuid.New()
	p := Principal{User: User{EnterpriseID: &id}, Role: Role{Kind: kindCustom, EnterpriseID: &id}, ActiveEnterpriseID: &id, grants: map[string]bool{"user.read": true, "enterprise.read": true}}
	if !p.AllowsEnterprise(id, "user.read") || p.AllowsEnterprise(other, "user.read") || p.AllowsEnterprise(id, "user.create") {
		t.Fatal("tenant scope")
	}
	defs, e := catalog(definitions())
	if e != nil {
		t.Fatal(e)
	}
	s := Service{catalog: defs}
	if !s.canGrant(p, []string{"user.read"}) || s.canGrant(p, []string{"enterprise.read"}) || s.canGrant(p, []string{"user.create"}) || s.canGrant(p, []string{"missing.permission"}) {
		t.Fatal("permission delegation")
	}
	for _, roleEnterprise := range []*uuid.UUID{nil, &other} {
		invalid := p
		invalid.Role.EnterpriseID = roleEnterprise
		if invalid.AllowsEnterprise(id, "user.read") || invalid.AllowsEnterprise(other, "user.read") {
			t.Fatal("inconsistent tenant membership must deny access")
		}
	}
	p.Role.Kind = kindSystem
	if p.AllowsEnterprise(id, "user.read") {
		t.Fatal("invalid system membership must deny access")
	}
	p.User.EnterpriseID = nil
	p.Role.EnterpriseID = nil
	p.ActiveEnterpriseID = nil
	if p.AllowsEnterprise(id, "user.read") {
		t.Fatal("global system must not imply tenant data access")
	}
}
func TestValidationAndRedaction(t *testing.T) {
	if v, e := normalizeLogin(" TEST.User "); e != nil || v != "TEST.User" {
		t.Fatal("login normalization")
	}
	for _, d := range []RoleDetails{{Name: "System"}, {Name: "administrator"}, {Name: "x", Permissions: []string{"a.b", "a.b"}}} {
		if _, e := normalizeRole(d); e == nil {
			t.Fatal("accepted invalid role")
		}
	}
	b, e := json.Marshal(Principal{User: User{PasswordHash: "secret-hash"}, Role: Role{NameKey: "secret-key"}})
	if e != nil || strings.Contains(string(b), "secret-") {
		t.Fatal("secret fields serialized")
	}
	b, e = json.Marshal(Session{TokenHash: "secret-token"})
	if e != nil || strings.Contains(string(b), "secret-token") {
		t.Fatal("session hash serialized")
	}
}

func TestPasswordLength(t *testing.T) {
	cases := []struct {
		name     string
		password string
		valid    bool
	}{
		{"empty", "", false},
		{"three ASCII characters", "abc", false},
		{"four ASCII characters", "abcd", true},
		{"three Cyrillic characters", "абв", false},
		{"four Cyrillic characters", "абвг", true},
		{"four emoji", "😀😀😀😀", true},
		{"1024 ASCII bytes", strings.Repeat("a", 1024), true},
		{"1025 ASCII bytes", strings.Repeat("a", 1025), false},
		{"1024 Cyrillic bytes", strings.Repeat("я", 512), true},
		{"1026 Cyrillic bytes", strings.Repeat("я", 513), false},
		{"NUL", "abcd\x00", false},
		{"invalid UTF-8", "abcd\xff", false},
		{"spaces preserved", "a b ", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := validatePassword(tc.password) == nil; got != tc.valid {
				t.Errorf("validatePassword accepted=%t, want %t", got, tc.valid)
			}
		})
	}
}

func TestLoginCase(t *testing.T) {
	for _, input := range []string{"system", "System", "SYSTEM", "Mr.Amperage", "I_1-@.x"} {
		if actual, err := normalizeLogin(" " + input + " "); err != nil || actual != input {
			t.Fatalf("login case changed: %q, %v", actual, err)
		}
	}
	for _, input := range []string{"ab", "abc def", "Юзер", "a\x00bc", strings.Repeat("a", 101)} {
		if _, err := normalizeLogin(input); err == nil {
			t.Fatalf("invalid login accepted: %q", input)
		}
	}
}

func TestLoginIndexes(t *testing.T) {
	sc, err := schema.Parse(&User{}, &sync.Map{}, schema.NamingStrategy{})
	if err != nil {
		t.Fatal(err)
	}
	exact := sc.LookIndex("idx_auth_users_login")
	if exact == nil || exact.Class != "UNIQUE" || len(exact.Fields) != 1 || exact.Fields[0].Expression != "" || exact.Fields[0].DBName != "login" {
		t.Fatal("exact login unique index misconfigured")
	}
	if sc.LookIndex("auth_users_login_fold") != nil {
		t.Fatal("case-insensitive login index must not exist")
	}
}
func TestPasswordValidationReasons(t *testing.T) {
	for _, tc := range []struct {
		password string
		reason   error
	}{{"abc", ErrPasswordTooShort}, {strings.Repeat("a", 1025), ErrPasswordTooLong}, {"abcd\x00", ErrPasswordInvalid}} {
		err := validatePassword(tc.password)
		if !errors.Is(err, tc.reason) || !errors.Is(err, ErrInvalid) {
			t.Fatal("validation reason or generic API classification changed")
		}
	}
}
