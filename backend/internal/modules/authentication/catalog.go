package authentication

import (
	"fmt"
	"regexp"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Definition is contributed by modules via Fx group auth_permissions. Explicit
// DefaultAdministrator grants a tenant permission to each built-in administrator.
type Definition struct {
	Code, Name                                  string
	Global, DefaultAdministrator, DefaultSystem bool
}

func definitions() []Definition {
	return []Definition{
		{Code: "enterprise.read", Name: "Read enterprises", Global: true, DefaultSystem: true},
		{Code: "enterprise.create", Name: "Create enterprises", Global: true, DefaultSystem: true},
		{Code: "enterprise.update", Name: "Update enterprises", Global: true, DefaultSystem: true},
		{Code: "enterprise.activate", Name: "Activate enterprises", Global: true, DefaultSystem: true},
		{Code: "enterprise.deactivate", Name: "Deactivate enterprises", Global: true, DefaultSystem: true},
		{Code: "enterprise.admin.manage", Name: "Provision enterprise administrators", Global: true, DefaultSystem: true},
		{Code: "user.read", Name: "Read users", DefaultAdministrator: true},
		{Code: "user.create", Name: "Create users", DefaultAdministrator: true},
		{Code: "user.update", Name: "Update users", DefaultAdministrator: true},
		{Code: "user.deactivate", Name: "Change user activity", DefaultAdministrator: true},
		{Code: "user.password.reset", Name: "Reset user password", DefaultAdministrator: true},
		{Code: "role.read", Name: "Read roles", DefaultAdministrator: true},
		{Code: "role.create", Name: "Create roles", DefaultAdministrator: true},
		{Code: "role.update", Name: "Update roles", DefaultAdministrator: true},
		{Code: "role.delete", Name: "Delete roles", DefaultAdministrator: true},
		{Code: "role.permissions.manage", Name: "Manage role permissions", DefaultAdministrator: true},
	}
}

var codePattern = regexp.MustCompile(`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`)

func catalog(defs []Definition) (map[string]Definition, error) {
	out := map[string]Definition{}
	for _, d := range defs {
		if !codePattern.MatchString(d.Code) || len(d.Code) > 120 || d.Name == "" || !validText(d.Name, 200) || (d.Global && d.DefaultAdministrator) || (!d.Global && d.DefaultSystem) {
			return nil, fmt.Errorf("invalid permission definition: %q", d.Code)
		}
		if _, ok := out[d.Code]; ok {
			return nil, fmt.Errorf("duplicate permission definition: %s", d.Code)
		}
		out[d.Code] = d
	}
	return out, nil
}
func (s *Service) syncCatalog(tx *gorm.DB) error {
	for _, d := range s.catalog {
		p := Permission{ID: uuid.New(), Code: d.Code, Name: d.Name, Global: d.Global}
		if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "code"}}, DoUpdates: clause.AssignmentColumns([]string{"name", "global"})}).Create(&p).Error; err != nil {
			return err
		}
	}
	// Removed or re-scoped codes cannot be used by custom roles; never resurrect removed grants.
	var all []Permission
	if err := tx.Find(&all).Error; err != nil {
		return err
	}
	for _, p := range all {
		d, ok := s.catalog[p.Code]
		if !ok || d.Global {
			if err := tx.Where("permission_id = ? AND role_id IN (SELECT id FROM auth_roles WHERE kind = ?)", p.ID, kindCustom).Delete(&RolePermission{}).Error; err != nil {
				return err
			}
		}
	}
	return nil
}
func (s *Service) builtinPermissions(tx *gorm.DB, r Role) error {
	codes := []string{}
	for c, d := range s.catalog {
		if r.Kind == kindSystem && d.Global && d.DefaultSystem || r.Kind == kindAdministrator && !(d.Global && d.DefaultAdministrator) || (!d.Global && d.DefaultSystem) {
			codes = append(codes, c)
		}
	}
	return replaceGrants(tx, r.ID, codes)
}
func replaceGrants(tx *gorm.DB, id uuid.UUID, codes []string) error {
	if err := tx.Where("role_id = ?", id).Delete(&RolePermission{}).Error; err != nil {
		return err
	}
	if len(codes) == 0 {
		return nil
	}
	var ps []Permission
	if err := tx.Where("code IN ?", codes).Find(&ps).Error; err != nil {
		return err
	}
	if len(ps) != len(codes) {
		return ErrInvalid
	}
	rows := make([]RolePermission, 0, len(ps))
	for _, p := range ps {
		rows = append(rows, RolePermission{RoleID: id, PermissionID: p.ID})
	}
	return tx.Create(&rows).Error
}
