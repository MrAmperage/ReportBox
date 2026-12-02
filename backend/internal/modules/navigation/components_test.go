package navigation

import "testing"

func TestComponentAllowlist(t *testing.T) {
	tests := []struct {
		name, key, scope string
		permissions      []string
		want             bool
	}{
		{"registered", "schema-designer", "global", []string{"schema.manage"}, true},
		{"additional restrictions", "schema-designer", "global", []string{"schema.manage", "enterprise.read"}, true},
		{"unknown", "unknown-page", "global", []string{"schema.manage"}, false},
		{"unimplemented", "dispatching", "global", []string{"schema.manage"}, false},
		{"arbitrary path", "../schema-designer", "global", []string{"schema.manage"}, false},
		{"wrong scope", "schema-designer", "enterprise", []string{"schema.manage"}, false},
		{"wrong permission", "schema-designer", "global", []string{"enterprise.read"}, false},
		{"empty permissions", "schema-designer", "global", nil, false},
		{"case sensitive", "Schema-Designer", "global", []string{"schema.manage"}, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := allowsComponent(tc.key, tc.scope, tc.permissions); got != tc.want {
				t.Fatalf("allowsComponent(%q, %q, %v) = %t, want %t", tc.key, tc.scope, tc.permissions, got, tc.want)
			}
		})
	}
}
