package authentication

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestOrganizationContextScope(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	p := Principal{User: User{ID: uuid.New()}, Role: Role{ID: uuid.New(), Kind: kindSystem}, SessionID: uuid.New(), grants: map[string]bool{"user.read": true}}
	if !p.IsGlobal() || p.EffectiveEnterpriseID() != nil {
		t.Fatal("global context")
	}
	global := p
	p.ActiveEnterpriseID = &a
	if p.IsGlobal() || !p.IsSystemAccount() || !p.AllowsEnterprise(a, "user.read") || p.AllowsEnterprise(b, "user.read") {
		t.Fatal("selected scope")
	}
	for _, key := range []string{"", globalContext, b.String()} {
		if !errors.Is(checkRequestContext(withExpectedContext(context.Background(), key), p), ErrConflict) {
			t.Fatalf("accepted stale context %q", key)
		}
	}
	if err := checkRequestContext(withExpectedContext(context.Background(), a.String()), p); err != nil {
		t.Fatal(err)
	}
	if SameStreamAccess(global, p) {
		t.Fatal("stream identity did not change")
	}
	q := p
	q.ActiveEnterpriseID = &b
	if SameStreamAccess(q, p) {
		t.Fatal("tenant switch did not invalidate stream")
	}
	p.User.EnterpriseID = &a
	p.Role.EnterpriseID = &a
	p.Role.Kind = kindAdministrator
	p.ActiveEnterpriseID = &b
	if p.IsSystemAccount() || !p.AllowsEnterprise(a, "user.read") || p.AllowsEnterprise(b, "user.read") {
		t.Fatal("fixed membership changed")
	}
}
