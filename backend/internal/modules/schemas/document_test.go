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
