package navigation

import (
	"github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"github.com/google/uuid"
	"testing"
)

func TestConfigurationAndAccess(t *testing.T) {
	id := uuid.New()
	parent := uuid.New()
	schemas := map[uuid.UUID]jsonengine.NavigationSchemaInfo{id: {ID: id, Source: "users", Scope: "enterprise", Permission: "user.read"}}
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
	bad.Route = "json-engine"
	if validate([]Item{g, bad}, schemas) == nil {
		t.Fatal("accepted reserved route")
	}
}
func TestEmptyAndComponent(t *testing.T) {
	if validate([]Item{}, nil) != nil {
		t.Fatal("empty menu rejected")
	}
	i := Item{ID: uuid.New(), Type: "component", Title: "Редактор", Icon: "setting", Scope: "global", Route: "editor", Permissions: []string{"jsonengine.manage"}, ComponentKey: "schema-designer"}
	if validate([]Item{i}, nil) != nil {
		t.Fatal("component rejected")
	}
	i.SchemaID = &i.ID
	if validate([]Item{i}, nil) == nil {
		t.Fatal("mixed target accepted")
	}
}
