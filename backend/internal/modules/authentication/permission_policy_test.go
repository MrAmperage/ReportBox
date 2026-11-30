package authentication

import "testing"

func TestDefaultPermissionPolicy(t *testing.T) {
	cases := []struct {
		name                  string
		definition            Definition
		system, administrator bool
	}{
		{"tenant opt in", Definition{DefaultAdministrator: true}, false, true},
		{"tenant opt out", Definition{}, false, false},
		{"global opt in", Definition{Global: true, DefaultSystem: true}, true, false},
		{"global opt out", Definition{Global: true}, false, false},
		{"invalid global administrator grant", Definition{Global: true, DefaultAdministrator: true}, false, false},
		{"invalid tenant system grant", Definition{DefaultSystem: true}, false, false},
		{"invalid global both", Definition{Global: true, DefaultAdministrator: true, DefaultSystem: true}, true, false},
		{"invalid tenant both", Definition{DefaultAdministrator: true, DefaultSystem: true}, false, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			for _, r := range []struct {
				kind string
				want bool
			}{
				{kindSystem, tc.system}, {kindAdministrator, tc.administrator}, {kindCustom, false}, {"unknown", false},
			} {
				if got := tc.definition.grantedByDefault(r.kind); got != r.want {
					t.Errorf("kind %s: got %t want %t", r.kind, got, r.want)
				}
			}
		})
	}
}
