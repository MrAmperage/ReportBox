package navigation

// Component metadata is the server-side allowlist, not the Angular loader.
// Keep it in sync with frontend/src/app/navigation/component.registry.ts.
// Configuration can narrow access, but cannot replace these minimum grants.
type componentDefinition struct {
	scope       string
	permissions []string
}

var registeredComponents = map[string]componentDefinition{
	"schema-designer": {scope: "global", permissions: []string{"schema.manage"}},
}

func allowsComponent(key, scope string, permissions []string) bool {
	definition, ok := registeredComponents[key]
	if !ok || definition.scope != scope || len(definition.permissions) == 0 {
		return false
	}
	granted := make(map[string]bool, len(permissions))
	for _, permission := range permissions {
		granted[permission] = true
	}
	for _, permission := range definition.permissions {
		if !granted[permission] {
			return false
		}
	}
	return true
}
