package sse

import (
	"encoding/json"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
)

type policy struct {
	permission string
	global     bool
}

var policies = map[string]policy{
	"jsonengine.schema.updated": {"jsonengine.manage", true},
	"enterprise.admin.changed":  {"enterprise.admin.manage", true}, "enterprise.created": {"enterprise.read", true}, "enterprise.updated": {"enterprise.read", true}, "enterprise.activity.changed": {"enterprise.read", true},
	"user.created": {"user.read", false}, "user.updated": {"user.read", false}, "user.activity.changed": {"user.read", false}, "role.created": {"role.read", false}, "role.updated": {"role.read", false}, "role.deleted": {"role.read", false}, "auth.permissions.changed": {"role.read", false},
}
var schemaReaderPolicies = map[string]policy{"jsonengine.schema.organizations.updated": {"enterprise.read", true}, "jsonengine.schema.administrators.updated": {"enterprise.admin.manage", true}, "jsonengine.schema.users.updated": {"user.read", false}, "jsonengine.schema.roles.updated": {"role.read", false}}

type audience struct {
	userID       string
	enterpriseID string
	system       bool
	grants       map[string]bool
}

func audienceFor(p authentication.Principal) audience {
	a := audience{userID: p.User.ID.String(), system: p.Role.Kind == "system", grants: map[string]bool{}}
	if p.User.EnterpriseID != nil {
		a.enterpriseID = p.User.EnterpriseID.String()
	}
	for _, c := range p.Permissions {
		if p.Has(c) {
			a.grants[c] = true
		}
	}
	return a
}
func (a audience) allows(e events.Event) bool {
	if e.Type == "navigation.changed" {
		return e.Scope == (events.Scope{}) && a.userID != "" && ((a.system && a.enterpriseID == "") || (!a.system && a.enterpriseID != ""))
	}
	if rule, ok := schemaReaderPolicies[e.Type]; ok {
		if e.Scope.EnterpriseID != "" || e.Scope.UserID != "" || !a.grants[rule.permission] {
			return false
		}
		if rule.global {
			return a.system && a.enterpriseID == ""
		}
		return !a.system && a.enterpriseID != ""
	}
	rule, ok := policies[e.Type]
	if !ok || !a.grants[rule.permission] {
		return false
	}
	if e.Scope.UserID != "" && e.Scope.UserID != a.userID {
		return false
	}
	if e.Type == "enterprise.admin.changed" {
		eid, err := uuid.Parse(e.Scope.EnterpriseID)
		return a.system && a.enterpriseID == "" && err == nil && eid != uuid.Nil
	}
	if rule.global {
		return a.system && a.enterpriseID == "" && e.Scope.EnterpriseID == ""
	}
	return !a.system && a.enterpriseID != "" && a.enterpriseID == e.Scope.EnterpriseID
}

type publicChange struct {
	ID           uuid.UUID `json:"id"`
	EnterpriseID string    `json:"enterpriseId,omitempty"`
}

func project(e events.Event) ([]byte, bool) {
	if e.Type == "navigation.changed" {
		if e.Scope != (events.Scope{}) {
			return nil, false
		}
		return []byte(`{"id":"00000000-0000-0000-0000-000000000001"}`), true
	}
	if _, ok := policies[e.Type]; !ok {
		if _, reader := schemaReaderPolicies[e.Type]; !reader || e.Scope.EnterpriseID != "" || e.Scope.UserID != "" {
			return nil, false
		}
	}
	var d publicChange
	if json.Unmarshal([]byte(e.Data), &d) != nil || d.ID == uuid.Nil {
		return nil, false
	}
	d.EnterpriseID = ""
	if e.Type == "enterprise.admin.changed" {
		eid, err := uuid.Parse(e.Scope.EnterpriseID)
		if err != nil || eid == uuid.Nil {
			return nil, false
		}
		d.EnterpriseID = eid.String()
	}
	data, err := json.Marshal(d)
	return data, err == nil
}
