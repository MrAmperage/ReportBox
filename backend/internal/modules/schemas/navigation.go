package schemas

import (
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// NavigationSchemas is a read-only catalog for the navigation module. The
// Schemas module owns the schema table; callers use their existing transaction.
type NavigationSchemas struct{}

type NavigationSchemaInfo struct {
	ID         uuid.UUID
	Source     string
	Scope      string
	Permission string
	Name       string
}

// Explicit dependency on the owner module.
func NewNavigationSchemas(_ *service) *NavigationSchemas { return &NavigationSchemas{} }

func (s *NavigationSchemas) RootSchemas(tx *gorm.DB) (map[uuid.UUID]NavigationSchemaInfo, error) {
	var records []Record
	if err := tx.Find(&records).Error; err != nil {
		return nil, err
	}
	result := make(map[uuid.UUID]NavigationSchemaInfo, len(records))
	for _, record := range records {
		info, err := inspect(record.Schema)
		if err != nil {
			return nil, err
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
