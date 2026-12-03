package sse

import (
	"encoding/json"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
)

type audience struct {
	userID       string
	enterpriseID string
	system       bool
	grants       map[string]bool
}

func audienceFor(p authentication.Principal) audience {
	a := audience{userID: p.User.ID.String(), system: p.IsGlobal(), grants: map[string]bool{}}
	if eid := p.EffectiveEnterpriseID(); eid != nil {
		a.enterpriseID = eid.String()
	}
	for _, c := range p.Permissions {
		if p.Has(c) {
			a.grants[c] = true
		}
	}
	return a
}
func (a audience) allows(policies *accesspolicy.Catalog, e events.Event) bool {
	rule, ok := policies.Event(e.Type)
	if !ok {
		return false
	}
	global := a.system && a.enterpriseID == ""
	tenant := !a.system && a.enterpriseID != ""
	if rule.Audience == accesspolicy.Authenticated {
		return e.Scope == (events.Scope{}) && a.userID != "" && (global || tenant)
	}
	if !a.grants[rule.Permission] {
		return false
	}
	if rule.Audience == accesspolicy.SharedGlobal || rule.Audience == accesspolicy.SharedEnterprise {
		if e.Scope != (events.Scope{}) {
			return false
		}
		return (rule.Audience == accesspolicy.SharedGlobal && global) || (rule.Audience == accesspolicy.SharedEnterprise && tenant)
	}
	if e.Scope.UserID != "" && e.Scope.UserID != a.userID {
		return false
	}
	switch rule.Audience {
	case accesspolicy.GlobalForEnterprise:
		eid, err := uuid.Parse(e.Scope.EnterpriseID)
		return global && err == nil && eid != uuid.Nil
	case accesspolicy.Global:
		return global && e.Scope.EnterpriseID == ""
	case accesspolicy.Enterprise:
		return tenant && a.enterpriseID == e.Scope.EnterpriseID
	default:
		return false
	}
}

type publicChange struct {
	ID           uuid.UUID `json:"id"`
	EnterpriseID string    `json:"enterpriseId,omitempty"`
}

func project(policies *accesspolicy.Catalog, e events.Event) ([]byte, bool) {
	rule, ok := policies.Event(e.Type)
	if !ok {
		return nil, false
	}
	if rule.Audience == accesspolicy.Authenticated || rule.Audience == accesspolicy.SharedGlobal || rule.Audience == accesspolicy.SharedEnterprise {
		if e.Scope != (events.Scope{}) {
			return nil, false
		}
	}
	if rule.Audience == accesspolicy.Authenticated {
		data, err := json.Marshal(publicChange{ID: uuid.MustParse(rule.FixedID)})
		return data, err == nil
	}
	var d publicChange
	if json.Unmarshal([]byte(e.Data), &d) != nil || d.ID == uuid.Nil {
		return nil, false
	}
	d.EnterpriseID = ""
	if rule.Audience == accesspolicy.GlobalForEnterprise {
		eid, err := uuid.Parse(e.Scope.EnterpriseID)
		if err != nil || eid == uuid.Nil {
			return nil, false
		}
		d.EnterpriseID = eid.String()
	}
	data, err := json.Marshal(d)
	return data, err == nil
}
