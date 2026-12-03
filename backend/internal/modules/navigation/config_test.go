package navigation

import (
	schemastore "github.com/MrAmperage/ReportBox/backend/internal/modules/schemas"
	"github.com/google/uuid"
	"testing"
)

func TestConfigurationAndAccess(t *testing.T) {
	id := uuid.New()
	parent := uuid.New()
	schemas := map[uuid.UUID]schemastore.NavigationSchemaInfo{id: {ID: id, Source: "users", Scope: "enterprise", Permission: "user.read"}}
	g := Item{ID: parent, Type: "group", Title: "Группа", Icon: "folder", Scope: "enterprise", Permissions: []string{"role.read"}}
	leaf := Item{ID: uuid.New(), ParentID: &parent, Type: "schema", Title: "Пользователи", Icon: "team", Scope: "enterprise", Route: "users", Permissions: []string{"user.read"}, SchemaID: &id}
	items := []Item{g, leaf}
	if err := validate(items, schemas); err != nil {
		t.Fatal(err)
	}
	if got := visible(items, "enterprise", func(p string) bool { return p == "user.read" }, schemas); len(got) != 0 {
		t.Fatal("parent restriction bypass")
	}
	if got := visible(items, "enterprise", func(string) bool { return true }, schemas); len(got) != 2 {
		t.Fatal("missing granted sections")
	}
	if len(visible(items, "global", func(string) bool { return true }, schemas)) != 0 {
		t.Fatal("scope bypass")
	}
	bad := leaf
	bad.Permissions = []string{"role.read"}
	if validate([]Item{g, bad}, schemas) == nil {
		t.Fatal("source permission bypass")
	}
	cycle := g
	cycle.ParentID = &parent
	if validate([]Item{cycle, leaf}, schemas) == nil {
		t.Fatal("accepted cycle")
	}
	bad = leaf
	bad.Route = "schema-designer"
	if validate([]Item{g, bad}, schemas) == nil {
		t.Fatal("accepted reserved route")
	}
}
func TestEmptyAndComponent(t *testing.T) {
	if validate([]Item{}, nil) != nil {
		t.Fatal("empty menu rejected")
	}
	i := Item{ID: uuid.New(), Type: "component", Title: "Редактор", Icon: "setting", Scope: "global", Route: "editor", Permissions: []string{"schema.manage"}, ComponentKey: "schema-designer"}
	if validate([]Item{i}, nil) != nil {
		t.Fatal("component rejected")
	}
	i.SchemaID = &i.ID
	if validate([]Item{i}, nil) == nil {
		t.Fatal("mixed target accepted")
	}
}

func TestComponentValidationAndProjection(t *testing.T) {
	item := Item{ID: uuid.New(), Type: "component", Title: "Редактор", Icon: "setting", Scope: "global", Route: "editor", Permissions: []string{"schema.manage"}, ComponentKey: "schema-designer"}
	all := func(string) bool { return true }
	if err := validate([]Item{item}, nil); err != nil {
		t.Fatal(err)
	}
	if got := visible([]Item{item}, "global", all, nil); len(got) != 1 {
		t.Fatal("registered component missing")
	}
	if got := visible([]Item{item}, "global", func(string) bool { return false }, nil); len(got) != 0 {
		t.Fatal("component visible without required grant")
	}
	restricted := item
	restricted.Permissions = []string{"schema.manage", "enterprise.read"}
	if err := validate([]Item{restricted}, nil); err != nil {
		t.Fatal(err)
	}
	if got := visible([]Item{restricted}, "global", func(p string) bool { return p == "schema.manage" }, nil); len(got) != 0 {
		t.Fatal("additional restriction ignored")
	}
	for name, change := range map[string]func(*Item){
		"unknown key":            func(i *Item) { i.ComponentKey = "unknown-page" },
		"unimplemented key":      func(i *Item) { i.ComponentKey = "dispatching" },
		"wrong scope":            func(i *Item) { i.Scope = "enterprise" },
		"missing required grant": func(i *Item) { i.Permissions = []string{"enterprise.read"} },
		"empty grants":           func(i *Item) { i.Permissions = []string{} },
		"mixed target":           func(i *Item) { i.SchemaID = &i.ID },
	} {
		t.Run(name, func(t *testing.T) {
			invalid := item
			change(&invalid)
			if validate([]Item{invalid}, nil) == nil {
				t.Fatal("invalid component accepted for persistence")
			}
			// Even a principal with every grant must not see an invalid stored item.
			if got := visible([]Item{invalid}, invalid.Scope, all, nil); len(got) != 0 {
				t.Fatal("invalid stored component exposed")
			}
		})
	}
	group := Item{ID: uuid.New(), Type: "group", Title: "Группа", Icon: "folder", Scope: "global", Permissions: []string{}}
	stale := item
	stale.ParentID = &group.ID
	stale.ComponentKey = "removed-component"
	if got := visible([]Item{group, stale}, "global", all, nil); len(got) != 0 {
		t.Fatal("group with only unavailable components exposed")
	}
}

func TestReferencedSchemas(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	items := []Item{
		{Type: "schema", Scope: "global", SchemaID: &a},
		{Type: "schema", Scope: "global", SchemaID: &a},
		{Type: "schema", Scope: "enterprise", SchemaID: &b},
		{Type: "group", Scope: "global", SchemaID: &b},
		{Type: "schema", Scope: "global"},
	}
	if ids := referencedSchemas(items, "global"); len(ids) != 1 || ids[0] != a {
		t.Fatalf("global IDs: %v", ids)
	}
	if ids := referencedSchemas(items, "enterprise"); len(ids) != 1 || ids[0] != b {
		t.Fatalf("tenant IDs: %v", ids)
	}
	if ids := referencedSchemas(items, ""); len(ids) != 2 || ids[0] != a || ids[1] != b {
		t.Fatalf("all IDs: %v", ids)
	}
	if ids := referencedSchemas(nil, "global"); len(ids) != 0 {
		t.Fatalf("empty IDs: %v", ids)
	}
}
