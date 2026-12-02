package jsonengine

import (
	"encoding/json"
	"fmt"
	"github.com/google/uuid"
	"io"
	"strings"
	"unicode/utf8"
)

// Schema is presentation only. Sources are trusted registrations; JSON never grants access.
type Schema struct {
	Type    string      `json:"type"`
	Source  string      `json:"source"`
	Title   string      `json:"title"`
	Columns []Column    `json:"columns"`
	Search  []string    `json:"search"`
	Filters []string    `json:"filters"`
	Profile Profile     `json:"profile"`
	Form    []FormField `json:"form"`
	Actions []string    `json:"actions"`
}
type Column struct {
	Field    string `json:"field"`
	Label    string `json:"label"`
	Width    int    `json:"width"`
	Sortable bool   `json:"sortable"`
}
type Profile struct {
	TitleField string `json:"titleField"`
	Tabs       []Tab  `json:"tabs"`
}
type Tab struct {
	ID     string  `json:"id"`
	Label  string  `json:"label"`
	Blocks []Block `json:"blocks"`
}
type Block struct {
	Label    string         `json:"label"`
	Kind     string         `json:"kind"`
	Columns  int            `json:"columns"`
	Fields   []DisplayField `json:"fields"`
	Relation string         `json:"relation,omitempty"`
	SchemaID *uuid.UUID     `json:"schemaId,omitempty"`
}
type DisplayField struct {
	Field string `json:"field"`
	Label string `json:"label"`
}
type FormField struct {
	Field string `json:"field"`
	Label string `json:"label"`
}
type FieldDefinition struct {
	Key        string `json:"key"`
	Label      string `json:"label"`
	Type       string `json:"type"`
	Editable   bool   `json:"editable"`
	Required   bool   `json:"required"`
	MaxLength  int    `json:"maxLength"`
	KeepInForm bool   `json:"keepInForm,omitempty"`
	Hint       string `json:"hint,omitempty"`
	TrueLabel  string `json:"trueLabel,omitempty"`
	FalseLabel string `json:"falseLabel,omitempty"`
}
type Option struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Source string `json:"source,omitempty"`
}

// Code identifies a source registration, never a stored schema.
type Definition struct {
	Code        string            `json:"code"`
	Name        string            `json:"name"`
	CreateLabel string            `json:"createLabel,omitempty"`
	Permission  string            `json:"-"`
	Global      bool              `json:"-"`
	RelatedOnly bool              `json:"relatedOnly,omitempty"`
	Fields      []FieldDefinition `json:"fields"`
	Actions     []Option          `json:"actions"`
	Relations   []Option          `json:"relations"`
}

func (d Definition) allowsRead(system, tenant, management, read bool) bool {
	if system && tenant {
		return false
	}
	if system {
		return management || (d.Global && read)
	}
	return tenant && !d.Global && read
}
func textOK(s string) bool {
	return strings.TrimSpace(s) != "" && utf8.ValidString(s) && utf8.RuneCountInString(s) <= 200 && !strings.ContainsRune(s, 0)
}
func (d Definition) Validate(s Schema) error {
	invalid := fmt.Errorf("invalid dictionary schema")
	if s.Type != "dictionary" || s.Source != d.Code || s.Search == nil || s.Filters == nil || s.Actions == nil || s.Form == nil || !textOK(s.Title) || len(s.Columns) == 0 || len(s.Columns) > 32 || len(s.Profile.Tabs) == 0 || len(s.Profile.Tabs) > 16 || len(s.Form) > 32 {
		return invalid
	}
	fields := map[string]FieldDefinition{}
	for _, f := range d.Fields {
		fields[f.Key] = f
	}
	display := func(key string) bool {
		f, ok := fields[key]
		return ok && f.Type != "password" && f.Type != "reference" && f.Type != "multiselect"
	}
	seen := map[string]bool{}
	for _, c := range s.Columns {
		if !display(c.Field) || seen[c.Field] || !textOK(c.Label) || c.Width < 80 || c.Width > 800 {
			return invalid
		}
		seen[c.Field] = true
	}
	if f, ok := fields[s.Profile.TitleField]; !ok || f.Type != "string" {
		return invalid
	}
	check := func(keys []string, allowed func(string) bool) bool {
		seen := map[string]bool{}
		for _, k := range keys {
			if seen[k] || !allowed(k) {
				return false
			}
			seen[k] = true
		}
		return true
	}
	if !check(s.Search, func(k string) bool {
		f := fields[k]
		return f.Type == "string" || f.Type == "textarea" || f.Type == "timezone"
	}) || !check(s.Filters, func(k string) bool { return fields[k].Type == "status" || fields[k].Type == "flag" }) || !check(s.Actions, func(k string) bool {
		for _, a := range d.Actions {
			if a.Key == k {
				return true
			}
		}
		return false
	}) {
		return invalid
	}
	seen = map[string]bool{}
	relations := map[string]bool{}
	for _, tab := range s.Profile.Tabs {
		if !textOK(tab.ID) || seen[tab.ID] || !textOK(tab.Label) || len(tab.Blocks) == 0 || len(tab.Blocks) > 16 {
			return invalid
		}
		seen[tab.ID] = true
		for _, b := range tab.Blocks {
			if !textOK(b.Label) {
				return invalid
			}
			switch b.Kind {
			case "fields":
				if b.Relation != "" || b.SchemaID != nil || b.Columns < 1 || b.Columns > 4 || len(b.Fields) == 0 || len(b.Fields) > 32 {
					return invalid
				}
				keys := map[string]bool{}
				for _, f := range b.Fields {
					if !display(f.Field) || keys[f.Field] || !textOK(f.Label) {
						return invalid
					}
					keys[f.Field] = true
				}
			case "relation":
				ok := false
				for _, r := range d.Relations {
					if r.Key == b.Relation {
						ok = true
					}
				}
				if !ok || b.Fields == nil || len(b.Fields) != 0 || relations[b.Relation] || b.SchemaID == nil || *b.SchemaID == uuid.Nil {
					return invalid
				}
				relations[b.Relation] = true
			default:
				return invalid
			}
		}
	}
	seen = map[string]bool{}
	for _, f := range s.Form {
		v, ok := fields[f.Field]
		if !ok || !v.Editable || seen[f.Field] || !textOK(f.Label) {
			return invalid
		}
		seen[f.Field] = true
	}
	for _, f := range d.Fields {
		if f.Editable && (f.Required || f.KeepInForm) && !seen[f.Key] {
			return invalid
		}
	}
	return nil
}
func Decode(r io.Reader, target any) error {
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	if err := d.Decode(target); err != nil {
		return err
	}
	if d.Decode(new(any)) != io.EOF {
		return fmt.Errorf("unexpected trailing JSON")
	}
	return nil
}
