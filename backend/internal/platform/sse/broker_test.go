package sse

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
	"testing"
)

func TestProjection(t *testing.T) {
	id := uuid.NewString()
	e := events.Event{Type: "user.updated", Data: `{"id":"` + id + `","passwordHash":"secret"}`}
	data, ok := project(e)
	if !ok || string(data) != `{"id":"`+id+`"}` {
		t.Fatal(string(data), ok)
	}
	e.Type = "private.event"
	if _, ok = project(e); ok {
		t.Fatal("private event projected")
	}
	e.Type = "user.updated"
	e.Data = `{"id":"bad"}`
	if _, ok = project(e); ok {
		t.Fatal("invalid DTO")
	}
	if (audience{}).allows(events.Event{Type: "enterprise.created"}) {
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
		{a, events.Event{Type: "user.updated"}, false},
		{a, events.Event{Type: "enterprise.updated"}, false},
		{a, events.Event{Type: "private.event", Scope: events.Scope{EnterpriseID: tenant}}, false},
		{sys, events.Event{Type: "enterprise.updated"}, true},
		{sys, events.Event{Type: "enterprise.updated", Scope: events.Scope{EnterpriseID: tenant}}, false},
		{sys, events.Event{Type: "user.updated", Scope: events.Scope{EnterpriseID: tenant}}, false},
	} {
		if got := tc.a.allows(tc.e); got != tc.want {
			t.Errorf("%+v got %t want %t", tc.e, got, tc.want)
		}
	}
}

func TestAdministratorNotificationPolicy(t *testing.T) {
	eid, id := uuid.NewString(), uuid.NewString()
	e := events.Event{Type: "enterprise.admin.changed", Scope: events.Scope{EnterpriseID: eid}, Data: `{"id":"` + id + `","enterpriseId":"forged","passwordHash":"secret"}`}
	sys := audience{system: true, grants: map[string]bool{"enterprise.admin.manage": true, "user.read": true}}
	if !sys.allows(e) {
		t.Fatal("system admin notification denied")
	}
	if (audience{system: true, grants: map[string]bool{"enterprise.read": true}}).allows(e) {
		t.Fatal("wrong global permission")
	}
	if (audience{enterpriseID: eid, grants: map[string]bool{"enterprise.admin.manage": true}}).allows(e) {
		t.Fatal("tenant received system event")
	}
	data, ok := project(e)
	if !ok || string(data) != `{"id":"`+id+`","enterpriseId":"`+eid+`"}` {
		t.Fatalf("projection: %s %t", data, ok)
	}
	e.Type = "user.updated"
	if sys.allows(e) {
		t.Fatal("system received tenant user event")
	}
	e.Type = "enterprise.admin.changed"
	e.Scope.EnterpriseID = ""
	if sys.allows(e) {
		t.Fatal("missing scope accepted")
	}
	if _, ok := project(e); ok {
		t.Fatal("missing scope projected")
	}
}

func TestJsonEnginePolicy(t *testing.T) {
	e := events.Event{Type: "jsonengine.schema.updated", Data: `{"id":"` + uuid.NewString() + `","schema":{"secret":true}}`}
	if !(audience{system: true, grants: map[string]bool{"jsonengine.manage": true}}).allows(e) {
		t.Fatal("System schema event denied")
	}
	if (audience{system: true, grants: map[string]bool{"enterprise.read": true}}).allows(e) {
		t.Fatal("event without management grant")
	}
	if (audience{enterpriseID: uuid.NewString(), grants: map[string]bool{"jsonengine.manage": true}}).allows(e) {
		t.Fatal("tenant schema event")
	}
	data, ok := project(e)
	if !ok || len(data) != 45 {
		t.Fatalf("unexpected projection: %s %t", data, ok)
	}
}

func TestJsonEngineReaderPolicy(t *testing.T) {
	eid := uuid.NewString()
	user := audience{enterpriseID: eid, grants: map[string]bool{"user.read": true}}
	role := audience{enterpriseID: eid, grants: map[string]bool{"role.read": true}}
	sys := audience{system: true, grants: map[string]bool{"enterprise.read": true, "enterprise.admin.manage": true, "user.read": true, "role.read": true, "jsonengine.manage": true}}
	tenantForged := audience{enterpriseID: eid, grants: map[string]bool{"enterprise.admin.manage": true, "enterprise.read": true, "jsonengine.manage": true}}
	for _, tc := range []struct {
		a    audience
		kind string
		want bool
	}{
		{user, "jsonengine.schema.users.updated", true}, {user, "jsonengine.schema.roles.updated", false}, {role, "jsonengine.schema.roles.updated", true},
		{role, "jsonengine.schema.users.updated", false}, {user, "jsonengine.schema.updated", false}, {sys, "jsonengine.schema.users.updated", false}, {sys, "jsonengine.schema.roles.updated", false},
		{sys, "jsonengine.schema.organizations.updated", true}, {sys, "jsonengine.schema.administrators.updated", true}, {tenantForged, "jsonengine.schema.organizations.updated", false}, {tenantForged, "jsonengine.schema.administrators.updated", false},
		{audience{}, "jsonengine.schema.users.updated", false}, {sys, "jsonengine.schema.unknown.updated", false},
	} {
		if got := tc.a.allows(events.Event{Type: tc.kind}); got != tc.want {
			t.Errorf("%s: %t want %t", tc.kind, got, tc.want)
		}
	}
	id := uuid.NewString()
	e := events.Event{Type: "jsonengine.schema.users.updated", Data: `{"id":"` + id + `","schema":{"secret":true}}`}
	data, ok := project(e)
	if !ok || string(data) != `{"id":"`+id+`"}` {
		t.Fatal("wrong projection", string(data), ok)
	}
	e.Scope.EnterpriseID = eid
	if user.allows(e) {
		t.Fatal("entity-scoped schema event accepted")
	}
	if _, ok := project(e); ok {
		t.Fatal("entity-scoped schema event projected")
	}
}
