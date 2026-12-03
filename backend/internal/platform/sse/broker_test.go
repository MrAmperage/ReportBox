package sse

import (
	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/navigation"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/schemas"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"testing"

	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
)

func testPolicies(t *testing.T) *accesspolicy.Catalog {
	t.Helper()
	sources := authentication.AdministrativeSourcePolicies()
	notifications := append(authentication.AdministrativeEventPolicies(), schemas.PublicEventPolicies()...)
	notifications = append(notifications, navigation.PublicEventPolicies()...)
	grants := map[string]bool{"enterprise.read": true, "enterprise.admin.manage": true, "schema.manage": true, "user.read": false, "role.read": false}
	c, err := accesspolicy.New(sources, notifications, grants)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestProjection(t *testing.T) {
	policies := testPolicies(t)
	id := uuid.NewString()
	e := events.Event{Type: "user.updated", Data: `{"id":"` + id + `","passwordHash":"secret"}`}
	data, ok := project(policies, e)
	if !ok || string(data) != `{"id":"`+id+`"}` {
		t.Fatal(string(data), ok)
	}
	e.Type = "private.event"
	if _, ok = project(policies, e); ok {
		t.Fatal("private event projected")
	}
	e.Type = "user.updated"
	e.Data = `{"id":"bad"}`
	if _, ok = project(policies, e); ok {
		t.Fatal("invalid DTO")
	}
	if (audience{}).allows(policies, events.Event{Type: "enterprise.created"}) {
		t.Fatal("anonymous global access")
	}
}
func TestBrokerLimits(t *testing.T) {
	b := New(events.New(), nil)
	id := uuid.New()
	for i := 0; i < maxPerUser; i++ {
		if !b.reserve(id) {
			t.Fatal("early limit")
		}
	}
	if b.reserve(id) {
		t.Fatal("limit bypass")
	}
	b.release(id)
	if !b.reserve(id) {
		t.Fatal("not released")
	}
	b.Close()
	if b.reserve(uuid.New()) {
		t.Fatal("closed broker")
	}
}
func TestPolicy(t *testing.T) {
	policies := testPolicies(t)
	tenant, other, user := uuid.NewString(), uuid.NewString(), uuid.NewString()
	a := audience{userID: user, enterpriseID: tenant, grants: map[string]bool{"user.read": true, "enterprise.read": true}}
	sys := audience{system: true, grants: map[string]bool{"enterprise.read": true, "user.read": true}}
	for _, tc := range []struct {
		a    audience
		e    events.Event
		want bool
	}{
		{a, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: tenant}}, true},
		{a, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: other}}, false},
		{a, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: tenant, UserID: user}}, true},
		{a, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: tenant, UserID: other}}, false},
		{a, events.Event{Type: "role.updated", Scope: events.Scope{EnterpriseID: tenant}}, false},
		{a, events.Event{Type: "user.updated"}, false}, {a, events.Event{Type: "enterprise.updated"}, false},
		{a, events.Event{Type: "private.event", Scope: events.Scope{EnterpriseID: tenant}}, false},
		{sys, events.Event{Type: "enterprise.updated"}, true}, {sys, events.Event{Type: "enterprise.updated", Scope: events.Scope{EnterpriseID: tenant}}, false}, {sys, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: tenant}}, false},
	} {
		if got := tc.a.allows(policies, tc.e); got != tc.want {
			t.Errorf("%+v got %t want %t", tc.e, got, tc.want)
		}
	}
}
func TestAdministratorNotificationPolicy(t *testing.T) {
	policies := testPolicies(t)
	eid, id := uuid.NewString(), uuid.NewString()
	e := events.Event{Type: "enterprise.admin.changed", Scope: events.Scope{EnterpriseID: eid}, Data: `{"id":"` + id + `","enterpriseId":"forged","passwordHash":"secret"}`}
	sys := audience{system: true, grants: map[string]bool{"enterprise.admin.manage": true, "user.read": true}}
	if !sys.allows(policies, e) {
		t.Fatal("system admin notification denied")
	}
	if (audience{system: true, grants: map[string]bool{"enterprise.read": true}}).allows(policies, e) {
		t.Fatal("wrong global permission")
	}
	if (audience{enterpriseID: eid, grants: map[string]bool{"enterprise.admin.manage": true}}).allows(policies, e) {
		t.Fatal("tenant received system event")
	}
	data, ok := project(policies, e)
	if !ok || string(data) != `{"id":"`+id+`","enterpriseId":"`+eid+`"}` {
		t.Fatalf("projection: %s %t", data, ok)
	}
	e.Type = "user.updated"
	if sys.allows(policies, e) {
		t.Fatal("system received tenant user event")
	}
	e.Type = "enterprise.admin.changed"
	e.Scope.EnterpriseID = ""
	if sys.allows(policies, e) {
		t.Fatal("missing scope accepted")
	}
	if _, ok := project(policies, e); ok {
		t.Fatal("missing scope projected")
	}
}
func TestSchemaPolicy(t *testing.T) {
	policies := testPolicies(t)
	e := events.Event{Type: "schema.changed", Data: `{"id":"` + uuid.NewString() + `","schema":{"secret":true}}`}
	if !(audience{system: true, grants: map[string]bool{"schema.manage": true}}).allows(policies, e) {
		t.Fatal("System schema event denied")
	}
	if (audience{system: true, grants: map[string]bool{"enterprise.read": true}}).allows(policies, e) {
		t.Fatal("event without management grant")
	}
	if (audience{enterpriseID: uuid.NewString(), grants: map[string]bool{"schema.manage": true}}).allows(policies, e) {
		t.Fatal("tenant schema event")
	}
	data, ok := project(policies, e)
	if !ok || len(data) != 45 {
		t.Fatalf("unexpected projection: %s %t", data, ok)
	}
}
func TestSchemaReaderPolicy(t *testing.T) {
	policies := testPolicies(t)
	eid := uuid.NewString()
	user := audience{enterpriseID: eid, grants: map[string]bool{"user.read": true}}
	role := audience{enterpriseID: eid, grants: map[string]bool{"role.read": true}}
	sys := audience{system: true, grants: map[string]bool{"enterprise.read": true, "enterprise.admin.manage": true, "user.read": true, "role.read": true, "schema.manage": true}}
	tenantForged := audience{enterpriseID: eid, grants: map[string]bool{"enterprise.admin.manage": true, "enterprise.read": true, "schema.manage": true}}
	for _, tc := range []struct {
		a    audience
		kind string
		want bool
	}{
		{user, "schema.users.changed", true}, {user, "schema.users.organization.changed", false}, {role, "schema.users.organization.changed", false}, {user, "schema.roles.changed", false}, {role, "schema.roles.changed", true}, {role, "schema.users.changed", false}, {user, "schema.changed", false}, {sys, "schema.users.changed", false}, {sys, "schema.roles.changed", false}, {sys, "schema.organizations.changed", true}, {sys, "schema.users.organization.changed", true}, {tenantForged, "schema.organizations.changed", false}, {tenantForged, "schema.users.organization.changed", false}, {audience{}, "schema.users.changed", false}, {sys, "schema.unknown.changed", false},
	} {
		if got := tc.a.allows(policies, events.Event{Type: tc.kind}); got != tc.want {
			t.Errorf("%s: %t want %t", tc.kind, got, tc.want)
		}
	}
	id := uuid.NewString()
	e := events.Event{Type: "schema.users.changed", Data: `{"id":"` + id + `","schema":{"secret":true}}`}
	data, ok := project(policies, e)
	if !ok || string(data) != `{"id":"`+id+`"}` {
		t.Fatal("wrong projection", string(data), ok)
	}
	e.Scope.EnterpriseID = eid
	if user.allows(policies, e) {
		t.Fatal("entity-scoped schema event accepted")
	}
	if _, ok := project(policies, e); ok {
		t.Fatal("entity-scoped schema event projected")
	}
}
