package authentication

import (
	"context"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// System operations coordinate both modules inside a single transaction.
func (s *Service) ListEnterprises(ctx context.Context, token string, o enterprise.ListOptions) ([]enterprise.Enterprise, error) {
	var out []enterprise.Enterprise
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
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
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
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
