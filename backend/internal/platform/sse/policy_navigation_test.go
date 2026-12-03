package sse

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"testing"
)

func TestNavigationNotification(t *testing.T) {
	policies := testPolicies(t)
	e := events.Event{Type: "navigation.changed", Data: `{"private":"must not leak"}`}
	for _, a := range []audience{{userID: "system", system: true}, {userID: "tenant", enterpriseID: "enterprise"}} {
		if !a.allows(policies, e) {
			t.Fatal("authenticated audience denied")
		}
	}
	if (audience{}).allows(policies, e) {
		t.Fatal("missing session allowed")
	}
	if b, ok := project(policies, e); !ok || string(b) != `{"id":"00000000-0000-0000-0000-000000000001"}` {
		t.Fatal("unexpected projection")
	}
	e.Scope.EnterpriseID = "enterprise"
	if (audience{userID: "tenant", enterpriseID: "enterprise"}).allows(policies, e) {
		t.Fatal("scoped navigation event allowed")
	}
	if _, ok := project(policies, e); ok {
		t.Fatal("scoped event projected")
	}
}
