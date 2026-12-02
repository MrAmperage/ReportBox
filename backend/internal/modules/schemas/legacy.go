package schemas

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// The only code aware of the retired storage format. AutoMigrate creates the
// new table first. Copy and validate all rows in a single transaction, then
// drop the old configuration table (not application data).
func (s *service) convertLegacy(tx *gorm.DB) error {
	const oldTable = "json_engine_schemas"
	if !tx.Migrator().HasTable(oldTable) {
		return nil
	}
	var count int64
	if err := tx.Model(&Record{}).Count(&count).Error; err != nil {
		return err
	}
	if count != 0 {
		return fmt.Errorf("both schema storage tables contain configuration; resolve before startup")
	}
	type oldRecord struct {
		Record
		Code string
	}
	var rows []oldRecord
	if err := tx.Table(oldTable).Find(&rows).Error; err != nil {
		return err
	}
	bySource := map[string]uuid.UUID{}
	for _, r := range rows {
		if r.Code != "" {
			bySource[r.Code] = r.ID
		}
	}
	for _, r := range rows {
		if r.Code != "" {
			var doc map[string]any
			dec := json.NewDecoder(strings.NewReader(string(r.Schema)))
			dec.UseNumber()
			if err := dec.Decode(&doc); err != nil || doc == nil {
				return fmt.Errorf("invalid legacy configuration %s", r.ID)
			}
			doc["source"] = r.Code
			doc["type"] = "dictionary"
			if r.Name == "" {
				r.Name, _ = doc["title"].(string)
			}
			// Legacy relation keys were source keys. Resolve only in this conversion.
			var convert func(any) error
			convert = func(v any) error {
				switch n := v.(type) {
				case map[string]any:
					if n["kind"] == "relation" {
						key, _ := n["relation"].(string)
						id, ok := bySource[key]
						if !ok {
							return fmt.Errorf("missing legacy relation %q", key)
						}
						n["schemaId"] = id.String()
					}
					for _, x := range n {
						if err := convert(x); err != nil {
							return err
						}
					}
				case []any:
					for _, x := range n {
						if err := convert(x); err != nil {
							return err
						}
					}
				}
				return nil
			}
			if err := convert(doc); err != nil {
				return err
			}
			raw, err := json.Marshal(doc)
			if err != nil {
				return err
			}
			r.Schema = raw
		}
		r.Name = strings.TrimSpace(r.Name)
		if !textOK(r.Name) {
			return fmt.Errorf("invalid legacy name %s", r.ID)
		}
		if _, err := inspect(r.Schema); err != nil {
			return err
		}
		if err := tx.Create(&r.Record).Error; err != nil {
			return err
		}
	}
	for _, r := range rows {
		var copied Record
		if err := tx.First(&copied, "id = ?", r.ID).Error; err != nil {
			return err
		}
		info, err := inspect(copied.Schema)
		if err != nil {
			return err
		}
		if err = s.validateLinks(tx, r.ID, info); err != nil {
			return err
		}
	}
	return tx.Exec("DROP TABLE json_engine_schemas").Error
}
