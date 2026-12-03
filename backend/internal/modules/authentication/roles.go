package authentication

import (
	"context"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"strings"
)

type RoleDetails struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Permissions []string `json:"permissions"`
}
type RoleView struct {
	Role
	Permissions []string `json:"permissions"`
}

func normalizeRole(d RoleDetails) (RoleDetails, error) {
	d.Name = strings.TrimSpace(d.Name)
	d.Description = strings.TrimSpace(d.Description)
	if d.Name == "" || !validText(d.Name, 100) || !validText(d.Description, 2000) || strings.EqualFold(d.Name, "System") || strings.EqualFold(d.Name, "Administrator") || len(d.Permissions) > 1000 {
		return RoleDetails{}, ErrInvalid
	}
	seen := map[string]bool{}
	for _, c := range d.Permissions {
		if seen[c] || !codePattern.MatchString(c) {
			return RoleDetails{}, ErrInvalid
		}
		seen[c] = true
	}
	return d, nil
}

func scopedRole(tx *gorm.DB, eid, id uuid.UUID) (Role, error) {
	var r Role
	err := tx.Where("id = ? AND enterprise_id = ?", id, eid).Take(&r).Error
	return r, missing(err)
}

// roleViews loads grants for an already authorized, scoped set of roles in bounded batches.
// Keep the input order, empty slices and the same catalog filtering as single-role reads.
func (s *Service) roleViews(tx *gorm.DB, roles []Role) ([]RoleView, error) {
	out := make([]RoleView, len(roles))
	if len(roles) == 0 {
		return out, nil
	}
	ids := make([]uuid.UUID, len(roles))
	positions := make(map[uuid.UUID]int, len(roles))
	for i, r := range roles {
		out[i] = RoleView{Role: r, Permissions: []string{}}
		ids[i] = r.ID
		positions[r.ID] = i
	}
	var grants []struct {
		RoleID uuid.UUID
		Code   string
	}
	for start := 0; start < len(ids); start += 1000 {
		end := min(start+1000, len(ids))
		grants = grants[:0]
		if err := tx.Table("auth_role_permissions AS rp").
			Select("rp.role_id, p.code").
			Joins("JOIN auth_permissions AS p ON p.id = rp.permission_id").
			Where("rp.role_id IN ?", ids[start:end]).
			Order("rp.role_id, p.code").Scan(&grants).Error; err != nil {
			return nil, err
		}
		for _, grant := range grants {
			i, ok := positions[grant.RoleID]
			if !ok {
				continue
			}
			d, ok := s.catalog[grant.Code]
			if ok && d.Global == (out[i].Kind == kindSystem) {
				out[i].Permissions = append(out[i].Permissions, grant.Code)
			}
		}
	}
	return out, nil
}

func (s *Service) roleView(tx *gorm.DB, r Role) (RoleView, error) {
	views, err := s.roleViews(tx, []Role{r})
	if err != nil {
		return RoleView{}, err
	}
	return views[0], nil
}
func (s *Service) canGrant(p Principal, codes []string) bool {
	for _, c := range codes {
		d, ok := s.catalog[c]
		if !ok || d.Global || !p.Has(c) {
			return false
		}
	}
	return true
}
func (s *Service) canManageRole(tx *gorm.DB, p Principal, r Role) error {
	if r.Kind != kindCustom {
		return ErrForbidden
	}
	v, err := s.roleView(tx, r)
	if err != nil {
		return err
	}
	if !s.canGrant(p, v.Permissions) {
		return ErrForbidden
	}
	return nil
}

func (s *Service) ListRoles(ctx context.Context, token string, eid uuid.UUID, limit, offset int) ([]RoleView, error) {
	if !(limit == -1 && offset == 0) && !validPage(limit, offset) {
		return nil, ErrInvalid
	}
	out := []RoleView{}
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.read"); err != nil {
			return err
		}
		var rows []Role
		q := tx.Where("enterprise_id = ?", eid).Order("name_key,id")
		if limit != -1 {
			q = q.Limit(limit).Offset(offset)
		}
		if err := q.Find(&rows).Error; err != nil {
			return err
		}
		views, err := s.roleViews(tx, rows)
		if err != nil {
			return err
		}
		out = views
		return nil
	})
	return out, err
}
func (s *Service) ListPermissions(ctx context.Context, token string, eid uuid.UUID) ([]Permission, error) {
	out := []Permission{}
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.read"); err != nil {
			return err
		}
		var ps []Permission
		if err := tx.Where(`"global" = false`).Order("code").Find(&ps).Error; err != nil {
			return err
		}
		for _, v := range ps {
			if d, ok := s.catalog[v.Code]; ok && !d.Global && p.Has(v.Code) {
				out = append(out, v)
			}
		}
		return nil
	})
	return out, err
}
func (s *Service) CreateRole(ctx context.Context, token string, eid uuid.UUID, d RoleDetails) (RoleView, error) {
	d, err := normalizeRole(d)
	if err != nil {
		return RoleView{}, err
	}
	var out RoleView
	err = s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.create"); err != nil {
			return err
		}
		if len(d.Permissions) > 0 && (!p.Has("role.permissions.manage") || !s.canGrant(p, d.Permissions)) {
			return ErrForbidden
		}
		r := Role{ID: uuid.New(), EnterpriseID: &eid, Name: d.Name, NameKey: strings.ToLower(d.Name), Description: d.Description, Kind: kindCustom}
		if err := tx.Create(&r).Error; err != nil {
			return conflict(err)
		}
		if err := replaceGrants(tx, r.ID, d.Permissions); err != nil {
			return err
		}
		out = RoleView{Role: r, Permissions: d.Permissions}
		if out.Permissions == nil {
			out.Permissions = []string{}
		}
		return nil
	})
	if err == nil {
		s.publish("role.created", eid, out.ID)
	}
	return out, err
}
func (s *Service) UpdateRole(ctx context.Context, token string, eid, id uuid.UUID, d RoleDetails) (RoleView, error) {
	d, err := normalizeRole(d)
	if err != nil {
		return RoleView{}, err
	}
	var out RoleView
	err = s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.update"); err != nil {
			return err
		}
		if p.Role.ID == id || !p.Has("role.permissions.manage") || !s.canGrant(p, d.Permissions) {
			return ErrForbidden
		}
		r, err := scopedRole(tx, eid, id)
		if err != nil {
			return err
		}
		if err := s.canManageRole(tx, p, r); err != nil {
			return err
		}
		if err := tx.Model(&r).Updates(map[string]any{"name": d.Name, "name_key": strings.ToLower(d.Name), "description": d.Description}).Error; err != nil {
			return conflict(err)
		}
		if err := replaceGrants(tx, id, d.Permissions); err != nil {
			return err
		}
		r, err = scopedRole(tx, eid, id)
		if err != nil {
			return err
		}
		out, err = s.roleView(tx, r)
		return err
	})
	if err == nil {
		s.access.invalidate(accessChange{RoleID: id})
		s.publish("role.updated", eid, id)
		s.publish("auth.permissions.changed", eid, id)
	}
	return out, err
}
func (s *Service) DeleteRole(ctx context.Context, token string, eid, id uuid.UUID) error {
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.delete"); err != nil {
			return err
		}
		r, err := scopedRole(tx, eid, id)
		if err != nil {
			return err
		}
		if err = s.canManageRole(tx, p, r); err != nil {
			return err
		}
		var n int64
		if err := tx.Unscoped().Model(&User{}).Where("role_id = ?", id).Count(&n).Error; err != nil {
			return err
		}
		if n > 0 {
			return ErrConflict
		}
		return conflict(tx.Delete(&r).Error)
	})
	if err == nil {
		s.publish("role.deleted", eid, id)
	}
	return err
}

// Point reads share the same authorization and scope as the list endpoint.
func (s *Service) GetRole(ctx context.Context, token string, eid, id uuid.UUID) (RoleView, error) {
	var out RoleView
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireTenant(p, eid, "role.read"); err != nil {
			return err
		}
		role, err := scopedRole(tx, eid, id)
		if err != nil {
			return err
		}
		out, err = s.roleView(tx, role)
		return err
	})
	return out, err
}
