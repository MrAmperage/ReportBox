package navigation

import (
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	schemastore "github.com/MrAmperage/ReportBox/backend/internal/modules/schemas"
	"github.com/google/uuid"
)

const maxItems = 256
const maxDepth = 8
const manage = "navigation.manage"
const eventName = "navigation.changed"

var configID = uuid.MustParse("00000000-0000-0000-0000-000000000001")
var slug = regexp.MustCompile(`^[a-z][a-z0-9-]{0,79}$`)
var permissionPattern = regexp.MustCompile(`^[a-z][a-z0-9_.-]{0,99}$`)
var icons = map[string]bool{"bank": true, "team": true, "safety-certificate": true, "setting": true, "appstore": true, "folder": true, "global": true, "table": true}
var reservedRoutes = map[string]bool{"schema-designer": true, "navigation-editor": true}

type Item struct {
	ID           uuid.UUID  `json:"id"`
	ParentID     *uuid.UUID `json:"parentId"`
	Type         string     `json:"type"`
	Title        string     `json:"title"`
	Icon         string     `json:"icon"`
	Order        int        `json:"order"`
	Scope        string     `json:"scope"`
	Permissions  []string   `json:"permissions"`
	Route        string     `json:"route,omitempty"`
	SchemaID     *uuid.UUID `json:"schemaId,omitempty"`
	ComponentKey string     `json:"componentKey,omitempty"`
}

func validate(items []Item, schemas map[uuid.UUID]schemastore.NavigationSchemaInfo) error {
	invalid := fmt.Errorf("invalid navigation configuration")
	if items == nil || len(items) > maxItems {
		return invalid
	}
	byID := make(map[uuid.UUID]Item, len(items))
	routes := map[string]bool{}
	for _, item := range items {
		if item.ID == uuid.Nil || byID[item.ID].ID != uuid.Nil || strings.TrimSpace(item.Title) != item.Title || item.Title == "" || !utf8.ValidString(item.Title) || utf8.RuneCountInString(item.Title) > 200 || strings.ContainsRune(item.Title, 0) || !icons[item.Icon] || item.Order < 0 || item.Order > 100000 || (item.Scope != "global" && item.Scope != "enterprise") || item.Permissions == nil || len(item.Permissions) > 64 {
			return invalid
		}
		byID[item.ID] = item
		seen := map[string]bool{}
		for _, p := range item.Permissions {
			if !permissionPattern.MatchString(p) || seen[p] {
				return invalid
			}
			seen[p] = true
		}
		switch item.Type {
		case "group":
			if item.Route != "" || item.SchemaID != nil || item.ComponentKey != "" {
				return invalid
			}
			continue
		case "schema":
			if item.SchemaID == nil || item.ComponentKey != "" {
				return invalid
			}
			schema, ok := schemas[*item.SchemaID]
			if !ok || schema.Scope != item.Scope || !seen[schema.Permission] {
				return invalid
			}
		case "component":
			if item.SchemaID != nil || !allowsComponent(item.ComponentKey, item.Scope, item.Permissions) {
				return invalid
			}
		default:
			return invalid
		}
		if !slug.MatchString(item.Route) || reservedRoutes[item.Route] || routes[item.Route] || len(item.Permissions) == 0 {
			return invalid
		}
		routes[item.Route] = true
	}
	for _, item := range items {
		visited := map[uuid.UUID]bool{item.ID: true}
		for parent, depth := item.ParentID, 1; parent != nil; depth++ {
			p, ok := byID[*parent]
			if !ok || visited[p.ID] || p.Type != "group" || p.Scope != item.Scope || depth >= maxDepth {
				return invalid
			}
			visited[p.ID] = true
			parent = p.ParentID
		}
	}
	return nil
}

// A parent may only restrict its descendants. Source and component permissions
// are mandatory even if a stale configuration is read after a definition changes.
func visible(items []Item, scope string, has func(string) bool, schemas map[uuid.UUID]schemastore.NavigationSchemaInfo) []Item {
	children := map[uuid.UUID][]Item{}
	for _, item := range items {
		parent := uuid.Nil
		if item.ParentID != nil {
			parent = *item.ParentID
		}
		children[parent] = append(children[parent], item)
	}
	var walk func(uuid.UUID, int) []Item
	walk = func(parent uuid.UUID, depth int) []Item {
		out := []Item{}
		if depth >= maxDepth {
			return out
		}
		for _, item := range children[parent] {
			if item.Scope != scope {
				continue
			}
			allowed := true
			for _, p := range item.Permissions {
				if !has(p) {
					allowed = false
					break
				}
			}
			if !allowed {
				continue
			}
			switch item.Type {
			case "group":
				nested := walk(item.ID, depth+1)
				if len(nested) > 0 {
					out = append(out, item)
					out = append(out, nested...)
				}
			case "schema":
				if item.SchemaID == nil || len(item.Permissions) == 0 {
					continue
				}
				s, ok := schemas[*item.SchemaID]
				if ok && s.Scope == scope && has(s.Permission) {
					out = append(out, item)
				}
			case "component":
				if item.SchemaID == nil && allowsComponent(item.ComponentKey, item.Scope, item.Permissions) {
					out = append(out, item)
				}
			}
		}
		return out
	}
	return walk(uuid.Nil, 0)
}

// Empty scope is used by the configuration editor to validate both scopes.
func referencedSchemas(items []Item, scope string) []uuid.UUID {
	ids := []uuid.UUID{}
	seen := map[uuid.UUID]bool{}
	for _, item := range items {
		if item.Type != "schema" || item.SchemaID == nil || *item.SchemaID == uuid.Nil || (scope != "" && item.Scope != scope) || seen[*item.SchemaID] {
			continue
		}
		seen[*item.SchemaID] = true
		ids = append(ids, *item.SchemaID)
	}
	return ids
}
