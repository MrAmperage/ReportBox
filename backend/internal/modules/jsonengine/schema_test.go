package jsonengine

import (
	"strings"
	"testing"
)

func fixture() (Definition, Schema) {
	d := Definition{Fields: []FieldDefinition{{Key: "name", Type: "string", Editable: true, Required: true}, {Key: "isActive", Type: "status"}}, Actions: []Option{{Key: "edit"}}, Relations: []Option{{Key: "admins"}}}
	s := Schema{Title: "Организации", Columns: []Column{{Field: "name", Label: "Имя", Width: 200}}, Search: []string{"name"}, Filters: []string{"isActive"}, Actions: []string{"edit"}, Profile: Profile{TitleField: "name", Tabs: []Tab{{ID: "main", Label: "Основное", Blocks: []Block{{Kind: "fields", Label: "Сведения", Columns: 2, Fields: []DisplayField{{Field: "name", Label: "Имя"}}}}}}}, Form: []FormField{{Field: "name", Label: "Имя"}}}
	return d, s
}
func TestSchemaValidation(t *testing.T) {
	d, s := fixture()
	if err := d.Validate(s); err != nil {
		t.Fatal(err)
	}
	tests := map[string]func(*Schema){"unknown column": func(s *Schema) { s.Columns[0].Field = "passwordHash" }, "missing required": func(s *Schema) { s.Form = []FormField{} }, "unsafe operation": func(s *Schema) { s.Actions = []string{"delete"} }, "bad filter": func(s *Schema) { s.Filters = []string{"name"} }, "bad width": func(s *Schema) { s.Columns[0].Width = 10000 }, "null search": func(s *Schema) { s.Search = nil }, "unknown relation": func(s *Schema) {
		s.Profile.Tabs[0].Blocks[0] = Block{Kind: "relation", Label: "X", Relation: "other", Fields: []DisplayField{}}
	}, "duplicate tab": func(s *Schema) { s.Profile.Tabs = append(s.Profile.Tabs, s.Profile.Tabs[0]) }, "readonly form": func(s *Schema) { s.Form = append(s.Form, FormField{Field: "isActive", Label: "X"}) }}
	for name, change := range tests {
		t.Run(name, func(t *testing.T) {
			d, s := fixture()
			change(&s)
			if d.Validate(s) == nil {
				t.Fatal("accepted invalid schema")
			}
		})
	}
}
func TestDecodeStrict(t *testing.T) {
	for _, raw := range []string{`{"title":"X","url":"/api/auth/me"}`, `{"columns":[{"field":"name","script":"x"}]}`, `{} {}`} {
		var s Schema
		if Decode(strings.NewReader(raw), &s) == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}
