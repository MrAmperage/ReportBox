package schemas

import (
	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// NavigationSchemas is a read-only catalog for the navigation module. The
// Schemas module owns the schema table; callers use their existing transaction.
type NavigationSchemas struct{ policies *accesspolicy.Catalog }

type NavigationSchemaInfo struct {
	ID         uuid.UUID
	Source     string
	Scope      string
	Permission string
	Name       string
}

// Explicit dependency on the owner module.
func NewNavigationSchemas(s *service) *NavigationSchemas {
	return &NavigationSchemas{policies: s.auth.Policies()}
}

func (s *NavigationSchemas) RootSchemas(tx *gorm.DB, ids []uuid.UUID) (map[uuid.UUID]NavigationSchemaInfo, error) {
	if len(ids) == 0 {
		return map[uuid.UUID]NavigationSchemaInfo{}, nil
	}
	var records []Record
	if err := tx.Select("id", "name", "schema").Where("id IN ?", ids).Find(&records).Error; err != nil {
		return nil, err
	}
	result := make(map[uuid.UUID]NavigationSchemaInfo, len(records))
	for _, record := range records {
		info, err := inspect(s.policies, record.Schema)
		if err != nil {
			// A stale source is unavailable, not a reason to block unrelated menu items.
			continue
		}
		d := info.Policy
		// Related contexts need a selected organization, not a root section.
		if d.RelatedOnly {
			continue
		}
		scope := "enterprise"
		if d.Global {
			scope = "global"
		}
		result[record.ID] = NavigationSchemaInfo{ID: record.ID, Source: info.Source, Scope: scope, Permission: d.Permission, Name: record.Name}
	}
	return result, nil
}
