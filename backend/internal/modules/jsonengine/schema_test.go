package jsonengine

import (
	"github.com/google/uuid"
	"strings"
	"testing"
)

func fixture() (Definition, Schema) {
	d := Definition{Code: "organizations", Fields: []FieldDefinition{{Key: "name", Type: "string", Editable: true, Required: true}, {Key: "isActive", Type: "status"}}, Actions: []Option{{Key: "edit"}}, Relations: []Option{{Key: "admins", Source: "administrators"}}}
	s := Schema{Type: "dictionary", Source: d.Code, Title: "Организации", Columns: []Column{{Field: "name", Label: "Имя", Width: 200}}, Search: []string{"name"}, Filters: []string{"isActive"}, Actions: []string{"edit"}, Profile: Profile{TitleField: "name", Tabs: []Tab{{ID: "main", Label: "Основное", Blocks: []Block{{Kind: "fields", Label: "Сведения", Columns: 2, Fields: []DisplayField{{Field: "name", Label: "Имя"}}}}}}}, Form: []FormField{{Field: "name", Label: "Имя"}}}
	return d, s
}
func TestSchemaValidation(t *testing.T) {
	d, s := fixture()
	if err := d.Validate(s); err != nil {
		t.Fatal(err)
	}
	tests := map[string]func(*Schema){"wrong type": func(s *Schema) { s.Type = "directory" }, "wrong source": func(s *Schema) { s.Source = "users" }, "unknown column": func(s *Schema) { s.Columns[0].Field = "passwordHash" }, "missing required": func(s *Schema) { s.Form = []FormField{} }, "unsafe operation": func(s *Schema) { s.Actions = []string{"delete"} }, "bad filter": func(s *Schema) { s.Filters = []string{"name"} }, "bad width": func(s *Schema) { s.Columns[0].Width = 10000 }, "null search": func(s *Schema) { s.Search = nil }, "unknown relation": func(s *Schema) {
		id := uuid.New()
		s.Profile.Tabs[0].Blocks[0] = Block{Kind: "relation", Label: "X", Relation: "other", SchemaID: &id, Fields: []DisplayField{}}
	}, "missing relation ID": func(s *Schema) {
		s.Profile.Tabs[0].Blocks[0] = Block{Kind: "relation", Label: "X", Relation: "admins", Fields: []DisplayField{}}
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
func TestInputOnlyFieldsAndFlags(t *testing.T) {
	d, s := fixture()
	d.Fields = append(d.Fields, FieldDefinition{Key: "password", Type: "password", Editable: true, Required: true}, FieldDefinition{Key: "roleId", Type: "reference", Editable: true, Required: true}, FieldDefinition{Key: "permissions", Type: "multiselect", Editable: true, KeepInForm: true}, FieldDefinition{Key: "isSystem", Type: "flag"})
	s.Form = append(s.Form, FormField{Field: "password", Label: "Пароль"}, FormField{Field: "roleId", Label: "Роль"}, FormField{Field: "permissions", Label: "Полномочия"})
	s.Filters = []string{"isSystem"}
	if err := d.Validate(s); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"password", "roleId", "permissions"} {
		col := s.Columns[0].Field
		s.Columns[0].Field = key
		if d.Validate(s) == nil {
			t.Fatalf("input-only column: %s", key)
		}
		s.Columns[0].Field = col
		profile := &s.Profile.Tabs[0].Blocks[0].Fields[0]
		old := profile.Field
		profile.Field = key
		if d.Validate(s) == nil {
			t.Fatalf("input-only profile: %s", key)
		}
		profile.Field = old
	}
	s.Form = s.Form[:len(s.Form)-1]
	if d.Validate(s) == nil {
		t.Fatal("required layout field removed")
	}
}
func TestDefinitionReadScopes(t *testing.T) {
	for _, tc := range []struct{ global, system, tenant, manage, read, want bool }{{true, true, false, true, false, true}, {false, true, false, true, false, true}, {true, true, false, false, true, true}, {false, true, false, false, true, false}, {false, false, true, false, true, true}, {false, false, true, true, false, false}, {true, false, true, true, true, false}, {true, false, false, true, true, false}, {false, true, true, true, true, false}, {false, false, false, true, true, false}} {
		if got := (Definition{Global: tc.global}).allowsRead(tc.system, tc.tenant, tc.manage, tc.read); got != tc.want {
			t.Errorf("%+v: %t", tc, got)
		}
	}
}
