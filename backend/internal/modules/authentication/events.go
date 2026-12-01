package authentication

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
)

type entityChanged struct {
	ID uuid.UUID `json:"id"`
}

func (s *Service) publish(kind string, eid, id uuid.UUID) {
	if s.events == nil {
		return
	}
	scope := events.Scope{}
	if eid != uuid.Nil {
		scope.EnterpriseID = eid.String()
	}
	if err := s.events.Publish(kind, scope, entityChanged{ID: id}); err != nil && s.log != nil {
		s.log.Warn("event publication failed", "type", kind, "error", err)
	}
}

// System mutations can only target the built-in Administrator role. Emit a distinct
// scoped notification, never expose arbitrary tenant user events to System.
func (s *Service) publishUserChange(kind string, eid, id uuid.UUID, administrator bool) {
	s.publish(kind, eid, id)
	if administrator {
		s.publish("enterprise.admin.changed", eid, id)
	}
}
