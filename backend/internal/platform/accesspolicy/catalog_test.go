package accesspolicy

import "testing"

func TestCatalog(t *testing.T) {
	grants := map[string]bool{"transport.read": false, "enterprise.admin.manage": true}
	source := Source{Key: "transport", Permission: "transport.read"}
	related := Source{Key: "transport", Scope: "organization", Permission: "enterprise.admin.manage", Global: true, RelatedOnly: true}
	event := Event{Name: "transport.updated", Permission: "transport.read", Audience: Enterprise}
	nav := Event{Name: "navigation.changed", Audience: Authenticated, FixedID: "00000000-0000-0000-0000-000000000001"}
	c, err := New([]Source{source, related}, []Event{event, nav}, grants)
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []Source{source, related} {
		got, ok := c.Source(s.Key, s.Scope)
		if !ok || got != s {
			t.Fatalf("source %v %t", got, ok)
		}
		reader, ok := c.Event(s.ReaderEvent())
		want := SharedEnterprise
		if s.Global {
			want = SharedGlobal
		}
		if !ok || reader.Audience != want || reader.Permission != s.Permission {
			t.Fatalf("reader %v %t", reader, ok)
		}
	}
	for _, e := range []Event{event, nav} {
		if got, ok := c.Event(e.Name); !ok || got != e {
			t.Fatalf("event %v %t", got, ok)
		}
	}
	if _, ok := c.Source("unknown", ""); ok {
		t.Fatal("unknown source")
	}
	if _, ok := c.Event("unknown.changed"); ok {
		t.Fatal("unknown event")
	}
	var empty *Catalog
	if _, ok := empty.Source("transport", ""); ok {
		t.Fatal("nil source catalog")
	}
	if _, ok := empty.Event(event.Name); ok {
		t.Fatal("nil event catalog")
	}
	for _, tc := range []struct {
		name    string
		sources []Source
		events  []Event
	}{
		{"duplicate source", []Source{source, source}, nil},
		{"unregistered source permission", []Source{{Key: "other", Permission: "unknown.read"}}, nil},
		{"source scope mismatch", []Source{{Key: "other", Permission: "transport.read", Global: true}}, nil},
		{"related source scope mismatch", []Source{{Key: "transport", Scope: "organization", Permission: "transport.read", RelatedOnly: true}}, nil},
		{"unsupported scope", []Source{{Key: "transport", Scope: "other", Permission: "transport.read"}}, nil},
		{"duplicate event", nil, []Event{event, event}},
		{"duplicate derived event", []Source{source}, []Event{{Name: source.ReaderEvent(), Permission: source.Permission, Audience: SharedEnterprise}}},
		{"unknown event permission", nil, []Event{{Name: "other.changed", Permission: "unknown.read", Audience: Enterprise}}},
		{"cross-scope notification", nil, []Event{{Name: event.Name, Permission: event.Permission, Audience: Global}}},
		{"invalid audience", nil, []Event{{Name: event.Name, Permission: event.Permission, Audience: 0}}},
		{"reserved name", nil, []Event{{Name: "stream.ready", Audience: Authenticated, FixedID: nav.FixedID}}},
		{"missing fixed ID", nil, []Event{{Name: nav.Name, Audience: Authenticated}}},
		{"permissionless domain event", nil, []Event{{Name: event.Name, Audience: Enterprise}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := New(tc.sources, tc.events, grants); err == nil {
				t.Fatal("invalid policy accepted")
			}
		})
	}
}

func TestReadPolicy(t *testing.T) {
	for _, c := range []struct{ global, system, tenant, manage, read, want bool }{
		{true, true, false, true, false, true}, {false, true, false, true, false, true}, {true, true, false, false, true, true}, {false, true, false, false, true, false}, {false, false, true, false, true, true}, {false, false, true, true, false, false}, {true, false, true, true, true, false}, {true, true, true, true, true, false},
	} {
		if (Source{Global: c.global}).AllowsRead(c.system, c.tenant, c.manage, c.read) != c.want {
			t.Errorf("unexpected access %+v", c)
		}
	}
}
