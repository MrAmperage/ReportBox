package organizations

import "testing"

func TestSourceMetadata(t *testing.T) {
	d := definition()
	if d.Code != "organizations" || !d.Global || d.Permission != "enterprise.read" || len(d.Relations) != 1 || d.Relations[0].Source != "administrators" {
		t.Fatal("invalid organizations source metadata")
	}
	required := map[string]bool{}
	for _, f := range d.Fields {
		if f.Editable && f.Required {
			required[f.Key] = true
		}
	}
	if !required["name"] || !required["timezone"] {
		t.Fatal("required fields missing")
	}
}
