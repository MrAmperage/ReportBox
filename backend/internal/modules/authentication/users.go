package authentication

import (
	"context"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"strings"
)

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

func scopedUser(tx *gorm.DB, eid, id uuid.UUID) (User, error) {
	var u User
	err := tx.Where("id = ? AND enterprise_id = ?", id, eid).Take(&u).Error
	return u, missing(err)
}

func (s *Service) ListUsers(ctx context.Context, token string, eid uuid.UUID, limit, offset int) ([]User, error) {
	if !(limit == -1 && offset == 0) && !validPage(limit, offset) {
		return nil, ErrInvalid
	}
	out := []User{}
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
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

// Point reads share the same authorization and scope as the list endpoint.
func (s *Service) GetUser(ctx context.Context, token string, eid, id uuid.UUID) (User, error) {
	var out User
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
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
