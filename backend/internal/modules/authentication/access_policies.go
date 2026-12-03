package authentication

import "github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"

// AdministrativeSourcePolicies declares the dictionary sources served by this module.
func AdministrativeSourcePolicies() []accesspolicy.Source {
	return []accesspolicy.Source{
		{Key: "organizations", Permission: "enterprise.read", Global: true},
		{Key: "users", Permission: "user.read"},
		{Key: "users", Scope: "organization", Permission: "enterprise.admin.manage", Global: true, RelatedOnly: true},
		{Key: "roles", Permission: "role.read"},
	}
}

// AdministrativeEventPolicies registers only public invalidations, not raw domain data.
func AdministrativeEventPolicies() []accesspolicy.Event {
	return []accesspolicy.Event{
		{Name: "enterprise.created", Permission: "enterprise.read", Audience: accesspolicy.Global},
		{Name: "enterprise.updated", Permission: "enterprise.read", Audience: accesspolicy.Global},
		{Name: "enterprise.activity.changed", Permission: "enterprise.read", Audience: accesspolicy.Global},
		{Name: "enterprise.admin.changed", Permission: "enterprise.admin.manage", Audience: accesspolicy.GlobalForEnterprise},
		{Name: "user.created", Permission: "user.read", Audience: accesspolicy.Enterprise},
		{Name: "user.updated", Permission: "user.read", Audience: accesspolicy.Enterprise},
		{Name: "user.activity.changed", Permission: "user.read", Audience: accesspolicy.Enterprise},
		{Name: "role.created", Permission: "role.read", Audience: accesspolicy.Enterprise},
		{Name: "role.updated", Permission: "role.read", Audience: accesspolicy.Enterprise},
		{Name: "role.deleted", Permission: "role.read", Audience: accesspolicy.Enterprise},
		{Name: "auth.permissions.changed", Permission: "role.read", Audience: accesspolicy.Enterprise},
	}
}
