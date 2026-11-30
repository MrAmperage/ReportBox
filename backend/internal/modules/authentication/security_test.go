package authentication

import (
	"encoding/json"
	"strings"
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
	p := Principal{User: User{EnterpriseID: &id}, Role: Role{Kind: kindCustom}, grants: map[string]bool{"user.read": true, "enterprise.read": true}}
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
	p.Role.Kind = kindSystem
	if p.AllowsEnterprise(id, "user.read") {
		t.Fatal("system must not imply tenant data access")
	}
}
func TestValidationAndRedaction(t *testing.T) {
	if v, e := normalizeLogin(" TEST.User "); e != nil || v != "test.user" {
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
