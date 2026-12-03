package authentication

import (
	"context"
	"errors"
	"strings"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/google/uuid"
	"gorm.io/gorm"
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
type UserDetails struct {
	Login      string    `json:"login"`
	FirstName  string    `json:"firstName"`
	LastName   string    `json:"lastName"`
	MiddleName string    `json:"middleName"`
	RoleID     uuid.UUID `json:"roleId"`
}
type CreateUserDetails struct {
	UserDetails
	Password string `json:"password"`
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
func normalizeUser(d UserDetails) (UserDetails, error) {
	var err error
	d.Login, err = normalizeLogin(d.Login)
	if err != nil {
		return UserDetails{}, err
	}
	d.FirstName = strings.TrimSpace(d.FirstName)
	d.LastName = strings.TrimSpace(d.LastName)
	d.MiddleName = strings.TrimSpace(d.MiddleName)
	if !validText(d.FirstName, 100) || !validText(d.LastName, 100) || !validText(d.MiddleName, 100) {
		return UserDetails{}, ErrInvalid
	}
	return d, nil
}
func scopedRole(tx *gorm.DB, eid, id uuid.UUID) (Role, error) {
	var r Role
	err := tx.Where("id = ? AND enterprise_id = ?", id, eid).Take(&r).Error
	return r, missing(err)
}
func scopedUser(tx *gorm.DB, eid, id uuid.UUID) (User, error) {
	var u User
	err := tx.Where("id = ? AND enterprise_id = ?", id, eid).Take(&u).Error
	return u, missing(err)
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
func requireTenant(p Principal, eid uuid.UUID, code string) error {
	if !p.AllowsEnterprise(eid, code) {
		return ErrForbidden
	}
	return nil
}
func requireGlobal(p Principal, code string) error {
	if !p.IsGlobal() || !p.Has(code) {
		return ErrForbidden
	}
	return nil
}
func conflict(err error) error {
	var e interface{ SQLState() string }
	if errors.As(err, &e) && (e.SQLState() == "23505" || e.SQLState() == "23503") {
		return ErrConflict
	}
	return err
}
func (s *Service) ListRoles(ctx context.Context, token string, eid uuid.UUID, limit, offset int) ([]RoleView, error) {
	if !(limit == -1 && offset == 0) && !validPage(limit, offset) {
		return nil, ErrInvalid
	}
	out := []RoleView{}
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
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
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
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
func (s *Service) ListUsers(ctx context.Context, token string, eid uuid.UUID, limit, offset int) ([]User, error) {
	if !(limit == -1 && offset == 0) && !validPage(limit, offset) {
		return nil, ErrInvalid
	}
	out := []User{}
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		q := tx.Where("enterprise_id = ?", eid)
		if p.IsGlobal() {
			if err := requireGlobal(p, "enterprise.admin.manage"); err != nil {
				return err
			}
			q = q.Where("role_id IN (SELECT id FROM auth_roles WHERE enterprise_id = ? AND kind = ?)", eid, kindAdministrator)
		} else if err := requireTenant(p, eid, "user.read"); err != nil {
			return err
		}
		if limit != -1 {
			q = q.Limit(limit).Offset(offset)
		}
		return q.Order("login,id").Find(&out).Error
	})
	return out, err
}
func (s *Service) targetRole(tx *gorm.DB, p Principal, eid, id uuid.UUID, code string) (Role, error) {
	if p.IsGlobal() {
		if err := requireGlobal(p, "enterprise.admin.manage"); err != nil {
			return Role{}, err
		}
		var r Role
		err := tx.Where("enterprise_id = ? AND kind = ?", eid, kindAdministrator).Take(&r).Error
		if err != nil {
			return Role{}, missing(err)
		}
		if id != uuid.Nil && id != r.ID {
			return Role{}, ErrForbidden
		}
		return r, nil
	}
	if err := requireTenant(p, eid, code); err != nil {
		return Role{}, err
	}
	r, err := scopedRole(tx, eid, id)
	if err != nil {
		return Role{}, err
	}
	return r, s.canManageRole(tx, p, r)
}
func (s *Service) manageableUser(tx *gorm.DB, p Principal, eid, id uuid.UUID, code string) (User, error) {
	if p.User.ID == id {
		return User{}, ErrForbidden
	}
	if p.IsGlobal() {
		if err := requireGlobal(p, "enterprise.admin.manage"); err != nil {
			return User{}, err
		}
	} else if err := requireTenant(p, eid, code); err != nil {
		return User{}, err
	}
	u, err := scopedUser(tx, eid, id)
	if err != nil {
		return User{}, err
	}
	r, err := scopedRole(tx, eid, u.RoleID)
	if err != nil {
		return User{}, err
	}
	if p.IsGlobal() {
		if r.Kind != kindAdministrator {
			return User{}, ErrForbidden
		}
	} else if err := s.canManageRole(tx, p, r); err != nil {
		return User{}, err
	}
	return u, nil
}
func (s *Service) CreateUser(ctx context.Context, token string, eid uuid.UUID, d CreateUserDetails) (User, error) {
	v, err := normalizeUser(d.UserDetails)
	if err != nil {
		return User{}, err
	}
	p, err := s.Authenticate(ctx, token)
	if err != nil {
		return User{}, err
	}
	if p.IsGlobal() {
		err = requireGlobal(p, "enterprise.admin.manage")
	} else {
		err = requireTenant(p, eid, "user.create")
	}
	if err != nil {
		return User{}, err
	}
	if err = s.acquireHash(ctx); err != nil {
		return User{}, err
	}
	hash, err := hashPassword(d.Password)
	<-s.hashSlots
	if err != nil {
		return User{}, err
	}
	var out User
	var administrator bool
	err = s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		administrator = p.IsGlobal()
		r, err := s.targetRole(tx, p, eid, v.RoleID, "user.create")
		if err != nil {
			return err
		}
		e, err := s.enterprises.WithTransaction(tx).GetByID(ctx, eid)
		if err != nil {
			return err
		}
		if !e.IsActive {
			return ErrForbidden
		}
		out = User{ID: uuid.New(), EnterpriseID: &eid, RoleID: r.ID, Login: v.Login, PasswordHash: hash, FirstName: v.FirstName, LastName: v.LastName, MiddleName: v.MiddleName, IsActive: true}
		return conflict(tx.Create(&out).Error)
	})
	if err == nil {
		s.publishUserChange("user.created", eid, out.ID, administrator)
	}
	return out, err
}
func (s *Service) UpdateUser(ctx context.Context, token string, eid, id uuid.UUID, d UserDetails) (User, error) {
	v, err := normalizeUser(d)
	if err != nil {
		return User{}, err
	}
	var out User
	var administrator bool
	err = s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		administrator = p.IsGlobal()
		u, err := s.manageableUser(tx, p, eid, id, "user.update")
		if err != nil {
			return err
		}
		r, err := s.targetRole(tx, p, eid, v.RoleID, "user.update")
		if err != nil {
			return err
		}
		if err := tx.Model(&u).Updates(map[string]any{"login": v.Login, "first_name": v.FirstName, "last_name": v.LastName, "middle_name": v.MiddleName, "role_id": r.ID}).Error; err != nil {
			return conflict(err)
		}
		if err := revoke(tx, "user_id = ?", id); err != nil {
			return err
		}
		out, err = scopedUser(tx, eid, id)
		return err
	})
	if err == nil {
		s.access.invalidate(accessChange{UserID: id})
		s.publishUserChange("user.updated", eid, id, administrator)
	}
	return out, err
}
func (s *Service) SetUserActive(ctx context.Context, token string, eid, id uuid.UUID, active bool) error {
	var administrator bool
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		administrator = p.IsGlobal()
		u, err := s.manageableUser(tx, p, eid, id, "user.deactivate")
		if err != nil {
			return err
		}
		if err := tx.Model(&u).Update("is_active", active).Error; err != nil {
			return err
		}
		if !active {
			return revoke(tx, "user_id = ?", id)
		}
		return nil
	})
	if err == nil {
		if !active {
			s.access.invalidate(accessChange{UserID: id})
		}
		s.publishUserChange("user.activity.changed", eid, id, administrator)
	}
	return err
}
func (s *Service) ResetPassword(ctx context.Context, token string, eid, id uuid.UUID, password string) error {
	p, err := s.Authenticate(ctx, token)
	if err != nil {
		return err
	}
	if p.IsGlobal() {
		err = requireGlobal(p, "enterprise.admin.manage")
	} else {
		err = requireTenant(p, eid, "user.password.reset")
	}
	if err != nil {
		return err
	}
	if err = s.acquireHash(ctx); err != nil {
		return err
	}
	hash, err := hashPassword(password)
	<-s.hashSlots
	if err != nil {
		return err
	}
	err = s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		u, err := s.manageableUser(tx, p, eid, id, "user.password.reset")
		if err != nil {
			return err
		}
		if err := tx.Model(&u).Update("password_hash", hash).Error; err != nil {
			return err
		}
		return revoke(tx, "user_id = ?", id)
	})
	if err == nil {
		s.access.invalidate(accessChange{UserID: id})
	}
	return err
}

// System operations coordinate both modules inside a single transaction.
func (s *Service) ListEnterprises(ctx context.Context, token string, o enterprise.ListOptions) ([]enterprise.Enterprise, error) {
	var out []enterprise.Enterprise
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireGlobal(p, "enterprise.read"); err != nil {
			return err
		}
		var err error
		out, err = s.enterprises.WithTransaction(tx).List(ctx, o)
		return err
	})
	return out, err
}
func (s *Service) GetEnterprise(ctx context.Context, token string, id uuid.UUID) (enterprise.Enterprise, error) {
	var out enterprise.Enterprise
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireGlobal(p, "enterprise.read"); err != nil {
			return err
		}
		var err error
		out, err = s.enterprises.WithTransaction(tx).GetByID(ctx, id)
		return err
	})
	return out, err
}
func (s *Service) CreateEnterprise(ctx context.Context, token string, d enterprise.Details) (enterprise.Enterprise, error) {
	var out enterprise.Enterprise
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireGlobal(p, "enterprise.create"); err != nil {
			return err
		}
		var err error
		out, err = s.enterprises.WithTransaction(tx).Create(ctx, d)
		if err != nil {
			return err
		}
		_, err = s.ensureRole(tx, &out.ID, kindAdministrator)
		return err
	})
	if err == nil {
		s.publish("enterprise.created", uuid.Nil, out.ID)
	}
	return out, err
}
func (s *Service) UpdateEnterprise(ctx context.Context, token string, id uuid.UUID, d enterprise.Details) (enterprise.Enterprise, error) {
	var out enterprise.Enterprise
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		if err := requireGlobal(p, "enterprise.update"); err != nil {
			return err
		}
		var err error
		out, err = s.enterprises.WithTransaction(tx).Update(ctx, id, d)
		return err
	})
	if err == nil {
		s.publish("enterprise.updated", uuid.Nil, id)
	}
	return out, err
}
func (s *Service) SetEnterpriseActive(ctx context.Context, token string, id uuid.UUID, active bool) (enterprise.Enterprise, error) {
	var out enterprise.Enterprise
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		code := "enterprise.deactivate"
		if active {
			code = "enterprise.activate"
		}
		if err := requireGlobal(p, code); err != nil {
			return err
		}
		var err error
		e := s.enterprises.WithTransaction(tx)
		if active {
			out, err = e.Activate(ctx, id)
		} else {
			out, err = e.Deactivate(ctx, id)
		}
		if err != nil {
			return err
		}
		if !active {
			if err := tx.Model(&User{}).Where("selected_enterprise_id = ?", id).Update("selected_enterprise_id", nil).Error; err != nil {
				return err
			}
			if err := tx.Model(&Session{}).Where("active_enterprise_id = ?", id).Update("active_enterprise_id", nil).Error; err != nil {
				return err
			}
			return revoke(tx, "user_id IN (SELECT id FROM auth_users WHERE enterprise_id = ?)", id)
		}
		return nil
	})
	if err == nil {
		if !active {
			s.access.invalidate(accessChange{EnterpriseID: id})
		}
		s.publish("enterprise.activity.changed", uuid.Nil, id)
	}
	return out, err
}

// Avoid accidental unlimited queries when used outside HTTP.
func validPage(limit, offset int) bool { return limit >= 1 && limit <= 200 && offset >= 0 }

// Point reads share the same authorization and scope as the list endpoint.
func (s *Service) GetRole(ctx context.Context, token string, eid, id uuid.UUID) (RoleView, error) {
	var out RoleView
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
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
func (s *Service) GetUser(ctx context.Context, token string, eid, id uuid.UUID) (User, error) {
	var out User
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		q := tx.Where("enterprise_id = ? AND id = ?", eid, id)
		if p.IsGlobal() {
			if err := requireGlobal(p, "enterprise.admin.manage"); err != nil {
				return err
			}
			q = q.Where("role_id IN (SELECT id FROM auth_roles WHERE enterprise_id = ? AND kind = ?)", eid, kindAdministrator)
		} else if err := requireTenant(p, eid, "user.read"); err != nil {
			return err
		}
		return missing(q.Take(&out).Error)
	})
	return out, err
}
