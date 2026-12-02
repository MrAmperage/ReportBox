package jsonengine

import (
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// NavigationSchemas is a read-only catalog for the navigation module. The
// JsonEngine module owns the schema table; callers use their existing transaction.
type NavigationSchemas struct{ service *service }

type NavigationSchemaInfo struct {
	ID         uuid.UUID
	Source     string
	Scope      string
	Permission string
	Name       string
}

func NewNavigationSchemas(s *service) *NavigationSchemas { return &NavigationSchemas{service: s} }

func (s *NavigationSchemas) RootSchemas(tx *gorm.DB) (map[uuid.UUID]NavigationSchemaInfo, error) {
	var records []Record
	if err := tx.Find(&records).Error; err != nil {
		return nil, err
	}
	result := make(map[uuid.UUID]NavigationSchemaInfo, len(records))
	for _, record := range records {
		d, ok := s.service.defs[record.Schema.Source]
		// Administrators need the selected organization and cannot be a root section.
		if !ok || d.RelatedOnly {
			continue
		}
		scope := "enterprise"
		if d.Global {
			scope = "global"
		}
		result[record.ID] = NavigationSchemaInfo{ID: record.ID, Source: record.Schema.Source, Scope: scope, Permission: d.Permission, Name: record.Name}
	}
	return result, nil
}
