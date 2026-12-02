package jsonengine

import (
	"encoding/json"
	"fmt"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"strings"
)

// This is a one-time compatibility conversion of the old UI configuration, not a database reset.
// AutoMigrate adds name with a safe empty default before this hook. The old columns are removed
// only after every existing document has been converted and validated successfully.
func (s *service) convertLegacy(tx *gorm.DB) error {
	if !tx.Migrator().HasColumn(&Record{}, "code") {
		return nil
	}
	type oldRecord struct {
		Record
		Code string
	}
	var rows []oldRecord
	if err := tx.Table("json_engine_schemas").Find(&rows).Error; err != nil {
		return err
	}
	bySource := map[string]uuid.UUID{}
	for _, r := range rows {
		bySource[r.Code] = r.ID
	}
	for _, r := range rows {
		d, ok := s.defs[r.Code]
		if !ok {
			return fmt.Errorf("unknown legacy JsonEngine source %q", r.Code)
		}
		r.Schema.Type = "dictionary"
		r.Schema.Source = r.Code
		for i := range r.Schema.Profile.Tabs {
			for j := range r.Schema.Profile.Tabs[i].Blocks {
				b := &r.Schema.Profile.Tabs[i].Blocks[j]
				if b.Kind == "relation" {
					target := ""
					for _, relation := range d.Relations {
						if relation.Key == b.Relation {
							target = relation.Source
							break
						}
					}
					id, ok := bySource[target]
					if !ok {
						return fmt.Errorf("missing legacy relation %q", b.Relation)
					}
					b.SchemaID = &id
				}
			}
		}
		r.Name = strings.TrimSpace(r.Schema.Title)
		if !textOK(r.Name) || d.Validate(r.Schema) != nil {
			return fmt.Errorf("invalid legacy JsonEngine schema %s", r.ID)
		}
		// Use the owning model and preserve both timestamps and UUID.
		raw, err := json.Marshal(r.Schema)
		if err != nil {
			return err
		}
		result := tx.Exec("UPDATE json_engine_schemas SET name = ?, schema = CAST(? AS jsonb) WHERE id = ?", r.Name, string(raw), r.ID)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return fmt.Errorf("legacy schema %s was not updated", r.ID)
		}
	}
	// Drop deprecated columns only after all documents have been saved.
	if err := tx.Exec("ALTER TABLE json_engine_schemas DROP COLUMN code, DROP COLUMN IF EXISTS revision").Error; err != nil {
		return err
	}
	return nil
}
