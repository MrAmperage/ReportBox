package authentication

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

var (
	ErrMultipleSystemAccounts = errors.New("multiple active System accounts")
	ErrSystemAccountChanged   = errors.New("System account changed during recovery")
	ErrUnchangedLogin         = errors.New("login unchanged")
)

// SystemAccount is the non-secret recovery target snapshot. Only the local
// administrative CLI uses this API; it is never registered as an HTTP route.
type SystemAccount struct {
	ID        uuid.UUID
	Login     string
	UpdatedAt time.Time
}

func activeSystemAccounts(tx *gorm.DB) *gorm.DB {
	return tx.Model(&User{}).
		Joins("JOIN auth_roles AS r ON r.id = auth_users.role_id").
		Where("auth_users.deleted_at IS NULL AND auth_users.enterprise_id IS NULL AND auth_users.is_active = true AND r.enterprise_id IS NULL AND r.kind = ? AND r.is_system = true", kindSystem)
}

// FindSystemAccount refuses to choose a target arbitrarily if more than one
// active System account exists. selector is optional and case-sensitive.
func FindSystemAccount(ctx context.Context, db *gorm.DB, selector string) (SystemAccount, error) {
	q := activeSystemAccounts(db.WithContext(ctx))
	if selector != "" {
		login, err := normalizeLogin(selector)
		if err != nil {
			return SystemAccount{}, err
		}
		selector = login
		q = q.Where("auth_users.login = ?", selector)
	}
	var rows []SystemAccount
	if err := q.Select("auth_users.id, auth_users.login, auth_users.updated_at").Limit(2).Scan(&rows).Error; err != nil {
		return SystemAccount{}, err
	}
	if len(rows) == 0 {
		return SystemAccount{}, ErrNotFound
	}
	if len(rows) != 1 {
		return SystemAccount{}, ErrMultipleSystemAccounts
	}
	if selector != "" && rows[0].Login != selector {
		return SystemAccount{}, ErrNotFound
	}
	return rows[0], nil
}

// ChangeSystemLogin changes only an existing active System account. Password
// hash, role, enterprise scope and every other account are left untouched.
func ChangeSystemLogin(ctx context.Context, db *gorm.DB, target SystemAccount, newLogin string) error {
	login, err := normalizeLogin(newLogin)
	if err != nil {
		return err
	}
	if login == target.Login {
		return ErrUnchangedLogin
	}
	return updateSystemAccount(ctx, db, target, map[string]any{"login": login})
}

// ResetSystemPassword is an explicitly privileged local recovery operation.
// Compute the hash before acquiring the shared authentication mutation lock.
func ResetSystemPassword(ctx context.Context, db *gorm.DB, target SystemAccount, password string) error {
	hash, err := hashPassword(password)
	if err != nil {
		return err
	}
	return updateSystemAccount(ctx, db, target, map[string]any{"password_hash": hash})
}

func updateSystemAccount(ctx context.Context, db *gorm.DB, target SystemAccount, fields map[string]any) error {
	// Use the same PostgreSQL advisory lock as the running server, even though
	// this command is a separate process. No bootstrap, HTTP or workers.
	s := &Service{db: db}
	return s.transaction(ctx, func(tx *gorm.DB) error {
		var current SystemAccount
		res := activeSystemAccounts(tx).Where("auth_users.id = ?", target.ID).
			Select("auth_users.id, auth_users.login, auth_users.updated_at").Scan(&current)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected != 1 || current.Login != target.Login || !current.UpdatedAt.Equal(target.UpdatedAt) {
			return ErrSystemAccountChanged
		}
		// The exact unique index on login is authoritative, including concurrent writes.
		res = tx.Model(&User{}).Where("id = ?", target.ID).Updates(fields)
		if res.Error != nil {
			return conflict(res.Error)
		}
		if res.RowsAffected != 1 {
			return ErrSystemAccountChanged
		}
		// Account change and revocation commit together or not at all.
		return revoke(tx, "user_id = ?", target.ID)
	})
}
