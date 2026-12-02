package accounts

import (
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"testing"
)

func testSchema(d j.Definition, titleField string) j.Schema {
	form := []j.FormField{}
	for _, f := range d.Fields {
		if f.Editable {
			form = append(form, j.FormField{Field: f.Key, Label: f.Label})
		}
	}
	return j.Schema{Type: "dictionary", Source: d.Code, Title: d.Name, Columns: []j.Column{{Field: titleField, Label: "Имя", Width: 200}}, Search: []string{}, Filters: []string{}, Profile: j.Profile{TitleField: titleField, Tabs: []j.Tab{{ID: "main", Label: "Основное", Blocks: []j.Block{{Kind: "fields", Label: "Имя", Columns: 1, Fields: []j.DisplayField{{Field: titleField, Label: "Имя"}}}}}}}, Form: form, Actions: []string{}}
}
func TestSourceMetadata(t *testing.T) {
	for _, d := range definitions() {
		field := "login"
		if d.Code == "roles" {
			field = "name"
		}
		if err := d.Validate(testSchema(d, field)); err != nil {
			t.Fatal(err)
		}
	}
}
func TestSecretAndRequiredFields(t *testing.T) {
	d := accountDefinition(false)
	s := testSchema(d, "login")
	s.Columns[0].Field = "password"
	if d.Validate(s) == nil {
		t.Fatal("password visible in list")
	}
	s = testSchema(d, "login")
	s.Form = s.Form[:len(s.Form)-1]
	if d.Validate(s) == nil {
		t.Fatal("missing password confirmation")
	}
	d = roleDefinition()
	s = testSchema(d, "name")
	s.Form = s.Form[:2]
	if d.Validate(s) == nil {
		t.Fatal("permission field lost")
	}
}
