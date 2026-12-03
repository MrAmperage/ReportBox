package schemas

import (
	"encoding/json"
	"testing"
)

func TestOpaqueDocument(t *testing.T) {
	cases := []struct {
		raw   string
		valid bool
		refs  int
	}{
		{`{"source":"users","scope":"organization"}`, true, 0},
		{`{"source":"users","scope":"enterprise"}`, false, 0},
		{`{"source":"users","scope":null}`, false, 0},
		{`{"source":"organizations","scope":"organization"}`, false, 0},
		{`{"source":"administrators"}`, false, 0},
		{`{"source":"users","anyProperty":{"x":true,"columns":"not a renderer contract"}}`, true, 0},
		{`{"source":"organizations","nested":[{"schemaId":"11111111-1111-4111-8111-111111111111"}]}`, true, 1},
		{`{"source":"organizations","nested":{"schemaId":"invalid"}}`, false, 0},
		{`{"source":"unknown"}`, false, 0}, {`{"source":1}`, false, 0}, {`[]`, false, 0}, {`null`, false, 0},
		{`{"source":"users"} {}`, false, 0}, {`{"source":"users","schemaId":null}`, false, 0},
	}
	for _, c := range cases {
		info, err := inspect(json.RawMessage(c.raw))
		if (err == nil) != c.valid || err == nil && len(info.References) != c.refs {
			t.Errorf("inspect(%s) = %+v, %v", c.raw, info, err)
		}
	}
}
func TestReadPolicy(t *testing.T) {
	for _, c := range []struct{ global, system, tenant, manage, read, want bool }{
		{true, true, false, true, false, true}, {false, true, false, true, false, true}, {true, true, false, false, true, true}, {false, true, false, false, true, false}, {false, false, true, false, true, true}, {false, false, true, true, false, false}, {true, false, true, true, true, false}, {true, true, true, true, true, false},
	} {
		if (sourcePolicy{Global: c.global}).allowsRead(c.system, c.tenant, c.manage, c.read) != c.want {
			t.Errorf("unexpected access %+v", c)
		}
	}
}

func TestUserContexts(t *testing.T) {
	for _, c := range []struct {
		raw, permission string
		global, related bool
	}{
		{`{"source":"users"}`, "user.read", false, false},
		{`{"source":"users","scope":"organization"}`, "enterprise.admin.manage", true, true},
	} {
		info, err := inspect(json.RawMessage(c.raw))
		if err != nil || info.Policy.Permission != c.permission || info.Policy.Global != c.global || info.Policy.RelatedOnly != c.related {
			t.Fatalf("%s: %+v %v", c.raw, info, err)
		}
	}
}

func TestReferencesFromUnregisteredDocuments(t *testing.T) {
	raw := json.RawMessage(`{"source":"obsolete","schemaId":"11111111-1111-4111-8111-111111111111"}`)
	if _, err := inspect(raw); err == nil {
		t.Fatal("unregistered document accepted")
	}
	doc, err := inspectDocument(raw)
	if err != nil || len(doc.References) != 1 {
		t.Fatalf("reference scan failed: %+v %v", doc, err)
	}
}
