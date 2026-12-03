package authentication

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Service struct {
	policies    *accesspolicy.Catalog
	events      *events.Bus
	log         *slog.Logger
	access      accessWatch
	db          *gorm.DB
	enterprises *enterprise.Service
	catalog     map[string]Definition
	settings    settings
	dummyHash   string
	limiter     *limiter
	hashSlots   chan struct{}
}

// Policies returns the immutable catalog shared by Schemas and SSE.
func (s *Service) Policies() *accesspolicy.Catalog { return s.policies }

// All access mutations acquire the exclusive lock; readers acquire the shared
// lock for the entire authorization and domain read. Never upgrade a reader
// to a writer, perform network I/O or hash passwords while holding the lock.
const authLockKey int64 = 721905611

func accessTransaction(ctx context.Context, db *gorm.DB, key int64, read bool, fn func(*gorm.DB) error) error {
	query := "SELECT pg_advisory_xact_lock(?)"
	if read {
		query = "SELECT pg_advisory_xact_lock_shared(?)"
	}
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(query, key).Error; err != nil {
			return err
		}
		return fn(tx)
	})
}
func (s *Service) transaction(ctx context.Context, fn func(*gorm.DB) error) error {
	return accessTransaction(ctx, s.db, authLockKey, false, fn)
}
func (s *Service) readTransaction(ctx context.Context, fn func(*gorm.DB) error) error {
	return accessTransaction(ctx, s.db, authLockKey, true, fn)
}
func (s *Service) bootstrap(ctx context.Context) error {
	// Compute password hash only when configured; existing credentials are never overwritten.
	var hash string
	var err error
	if s.settings.password != "" {
		hash, err = hashPassword(s.settings.password)
		if err != nil {
			return fmt.Errorf("invalid AUTH_BOOTSTRAP_PASSWORD: %w", err)
		}
	}
	return s.transaction(ctx, func(tx *gorm.DB) error {
		if err := s.syncCatalog(tx); err != nil {
			return err
		}
		system, err := s.ensureRole(tx, nil, kindSystem)
		if err != nil {
			return err
		}
		for offset := 0; ; offset += 200 {
			ents, err := s.enterprises.WithTransaction(tx).List(ctx, enterprise.ListOptions{Limit: 200, Offset: offset})
			if err != nil {
				return err
			}
			for _, e := range ents {
				if _, err := s.ensureRole(tx, &e.ID, kindAdministrator); err != nil {
					return err
				}
			}
			if len(ents) < 200 {
				break
			}
		}
		var n int64
		if err := tx.Model(&User{}).Where("role_id = ? AND enterprise_id IS NULL AND is_active = true", system.ID).Count(&n).Error; err != nil {
			return err
		}
		if n > 0 {
			return nil
		}
		if hash == "" {
			return fmt.Errorf("no active System account; set AUTH_BOOTSTRAP_PASSWORD for first startup")
		}
		now := time.Now().UTC()
		u := User{ID: uuid.New(), RoleID: system.ID, Login: s.settings.login, PasswordHash: hash, IsActive: true, CreatedAt: now, UpdatedAt: now}
		return tx.Create(&u).Error
	})
}
func (s *Service) ensureRole(tx *gorm.DB, eid *uuid.UUID, kind string) (Role, error) {
	var r Role
	q := tx.Where("kind = ?", kind)
	if eid == nil {
		q = q.Where("enterprise_id IS NULL")
	} else {
		q = q.Where("enterprise_id = ?", *eid)
	}
	err := q.Take(&r).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		name := "Administrator"
		if kind == kindSystem {
			name = "System"
		}
		r = Role{ID: uuid.New(), EnterpriseID: eid, Name: name, NameKey: strings.ToLower(name), Kind: kind, IsSystem: true}
		err = tx.Create(&r).Error
	}
	if err != nil {
		return Role{}, err
	}
	return r, s.builtinPermissions(tx, r)
}

type Principal struct {
	User                 User       `json:"user"`
	Role                 Role       `json:"role"`
	Permissions          []string   `json:"permissions"`
	SessionID            uuid.UUID  `json:"sessionId"`
	ActiveEnterpriseID   *uuid.UUID `json:"activeEnterpriseId"`
	ActiveEnterpriseName string     `json:"activeEnterpriseName"`
	grants               map[string]bool
}

func (p Principal) Has(code string) bool { return p.grants[code] }
func (p Principal) AllowsEnterprise(id uuid.UUID, code string) bool {
	eid := p.EffectiveEnterpriseID()
	return eid != nil && *eid == id && p.Has(code)
}
func sameEnterprise(a, b *uuid.UUID) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}
func missing(err error) error {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return ErrNotFound
	}
	return err
}
func (s *Service) resolve(tx *gorm.DB, hash string) (Principal, error) {
	if hash == "" {
		return Principal{}, ErrUnauthorized
	}
	var session Session
	now := time.Now().UTC()
	if err := tx.Where("token_hash = ? AND revoked_at IS NULL AND expires_at > ?", hash, now).Take(&session).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return Principal{}, ErrUnauthorized
		}
		return Principal{}, err
	}
	p, err := s.principal(tx, session.UserID, session.ActiveEnterpriseID, false)
	if err != nil {
		return Principal{}, err
	}
	p.SessionID = session.ID
	return p, nil
}
func (s *Service) principal(tx *gorm.DB, uid uuid.UUID, selected *uuid.UUID, restore bool) (Principal, error) {
	var u User
	if err := tx.Where("id = ? AND is_active = true", uid).Take(&u).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return Principal{}, ErrUnauthorized
		}
		return Principal{}, err
	}
	var r Role
	if err := tx.Where("id = ?", u.RoleID).Take(&r).Error; err != nil {
		return Principal{}, err
	}
	if !sameEnterprise(u.EnterpriseID, r.EnterpriseID) || (u.EnterpriseID == nil) != (r.Kind == kindSystem) {
		return Principal{}, ErrUnauthorized
	}
	p := Principal{User: u, Role: r, Permissions: []string{}, grants: map[string]bool{}}
	effectiveRole := r
	eid := u.EnterpriseID
	if r.Kind == kindSystem {
		if restore {
			selected = u.SelectedEnterpriseID
		}
		eid = selected
	}
	if eid != nil {
		e, err := s.enterprises.WithTransaction(tx).GetByID(tx.Statement.Context, *eid)
		if err != nil && !errors.Is(err, enterprise.ErrNotFound) {
			return Principal{}, err
		}
		if err != nil || !e.IsActive {
			if r.Kind != kindSystem {
				return Principal{}, ErrUnauthorized
			}
			// A removed or disabled selection never prevents System from entering the global area.
		} else {
			p.ActiveEnterpriseID = &e.ID
			p.ActiveEnterpriseName = e.Name
			if r.Kind == kindSystem {
				effectiveRole = Role{}
				if err := tx.Where("enterprise_id = ? AND kind = ?", e.ID, kindAdministrator).Take(&effectiveRole).Error; err != nil {
					return Principal{}, err
				}
			}
		}
	}
	var codes []string
	if err := tx.Model(&Permission{}).Joins("JOIN auth_role_permissions rp ON rp.permission_id = auth_permissions.id").Where("rp.role_id = ?", effectiveRole.ID).Order("auth_permissions.code").Pluck("auth_permissions.code", &codes).Error; err != nil {
		return Principal{}, err
	}
	for _, code := range codes {
		d, ok := s.catalog[code]
		if ok && d.Global == p.IsGlobal() {
			p.grants[code] = true
			p.Permissions = append(p.Permissions, code)
		}
	}
	return p, nil
}
func (s *Service) Authenticate(ctx context.Context, token string) (Principal, error) {
	var result Principal
	err := s.withReader(ctx, token, func(_ *gorm.DB, p Principal) error { result = p; return nil })
	return result, err
}
func (s *Service) withActor(ctx context.Context, token string, fn func(*gorm.DB, Principal) error) error {
	return s.authorized(ctx, token, false, fn)
}

// The only allowed write in a reader transaction is the session activity touch.
// The callback must not change data, permissions, sessions or organization context.
func (s *Service) withReader(ctx context.Context, token string, fn func(*gorm.DB, Principal) error) error {
	return s.authorized(ctx, token, true, fn)
}
func (s *Service) authorized(ctx context.Context, token string, read bool, fn func(*gorm.DB, Principal) error) error {
	hash := tokenHash(token)
	if hash == "" {
		return ErrUnauthorized
	}
	return accessTransaction(ctx, s.db, authLockKey, read, func(tx *gorm.DB) error {
		p, err := s.resolve(tx, hash)
		if err != nil {
			return err
		}
		if err := checkRequestContext(ctx, p); err != nil {
			return err
		}
		now := time.Now().UTC()
		// Concurrent requests in one session can contend on this row only when
		// the minute-based activity timestamp needs updating.
		if err := tx.Model(&Session{}).Where("id = ? AND last_activity_at < ?", p.SessionID, now.Add(-time.Minute)).Update("last_activity_at", now).Error; err != nil {
			return err
		}
		return fn(tx, p)
	})
}
func (s *Service) acquireHash(ctx context.Context) error {
	select {
	case s.hashSlots <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	default:
		return ErrRateLimited
	}
}
func (s *Service) Login(ctx context.Context, login, password, ip, agent string) (string, Principal, error) {
	login, err := normalizeLogin(login)
	if err != nil || len(password) > 1024 {
		return "", Principal{}, ErrUnauthorized
	}
	if !s.limiter.allow(ip, login, time.Now()) {
		return "", Principal{}, ErrRateLimited
	}
	if err = s.acquireHash(ctx); err != nil {
		return "", Principal{}, err
	}
	defer func() { <-s.hashSlots }()
	var u User
	err = s.db.WithContext(ctx).Where("login = ?", login).Take(&u).Error
	hash := s.dummyHash
	if err == nil {
		hash = u.PasswordHash
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return "", Principal{}, err
	}
	if !verifyPassword(password, hash) || u.ID == uuid.Nil || u.Login != login {
		return "", Principal{}, ErrUnauthorized
	}
	token, digest, err := newToken()
	if err != nil {
		return "", Principal{}, err
	}
	var p Principal
	err = s.transaction(ctx, func(tx *gorm.DB) error {
		var e error
		p, e = s.principal(tx, u.ID, nil, true)
		if e != nil {
			return e
		}
		// Recheck the login as well: an administrative rename may have committed
		// while password verification was running outside the advisory lock.
		if p.User.PasswordHash != hash || p.User.Login != login {
			return ErrUnauthorized
		}
		now := time.Now().UTC()
		session := Session{ID: uuid.New(), UserID: u.ID, TokenHash: digest, IPAddress: truncate(ip, 128), UserAgent: truncate(agent, 512), CreatedAt: now, LastActivityAt: now, ExpiresAt: now.Add(sessionLifetime)}
		if p.Role.Kind == kindSystem {
			session.ActiveEnterpriseID = p.ActiveEnterpriseID
		}
		if err := tx.Create(&session).Error; err != nil {
			return err
		}
		p.SessionID = session.ID
		return nil
	})
	if err != nil {
		return "", Principal{}, err
	}
	return token, p, nil
}
func truncate(v string, n int) string {
	v = strings.ToValidUTF8(strings.ReplaceAll(v, "\x00", ""), "")
	r := []rune(v)
	if len(r) > n {
		return string(r[:n])
	}
	return v
}
func (s *Service) Sessions(ctx context.Context, token string) ([]Session, error) {
	out := []Session{}
	err := s.withReader(ctx, token, func(tx *gorm.DB, p Principal) error {
		return tx.Where("user_id = ? AND revoked_at IS NULL AND expires_at > ?", p.User.ID, time.Now().UTC()).Order("created_at DESC").Limit(200).Find(&out).Error
	})
	return out, err
}
func (s *Service) RevokeSession(ctx context.Context, token string, id uuid.UUID) error {
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error {
		r := tx.Model(&Session{}).Where("id = ? AND user_id = ? AND revoked_at IS NULL", id, p.User.ID).Update("revoked_at", time.Now().UTC())
		if r.Error != nil {
			return r.Error
		}
		if r.RowsAffected == 0 {
			return ErrNotFound
		}
		return nil
	})
	if err == nil {
		s.access.invalidate(accessChange{SessionID: id})
	}
	return err
}
func (s *Service) Logout(ctx context.Context, token string) error {
	var id uuid.UUID
	err := s.withActor(ctx, token, func(tx *gorm.DB, p Principal) error { id = p.SessionID; return revoke(tx, "id = ?", id) })
	if err == nil {
		s.access.invalidate(accessChange{SessionID: id})
	}
	return err
}
func revoke(tx *gorm.DB, where string, arg any) error {
	return tx.Model(&Session{}).Where("revoked_at IS NULL").Where(where, arg).Update("revoked_at", time.Now().UTC()).Error
}
func (s *Service) ChangePassword(ctx context.Context, token, old, new string) error {
	p, err := s.Authenticate(ctx, token)
	if err != nil {
		return err
	}
	if err = s.acquireHash(ctx); err != nil {
		return err
	}
	defer func() { <-s.hashSlots }()
	if !verifyPassword(old, p.User.PasswordHash) {
		return ErrUnauthorized
	}
	hash, err := hashPassword(new)
	if err != nil {
		return err
	}
	err = s.withActor(ctx, token, func(tx *gorm.DB, current Principal) error {
		if current.User.PasswordHash != p.User.PasswordHash {
			return ErrUnauthorized
		}
		if err := tx.Model(&User{}).Where("id = ?", p.User.ID).Update("password_hash", hash).Error; err != nil {
			return err
		}
		return revoke(tx, "user_id = ?", p.User.ID)
	})
	if err == nil {
		s.access.invalidate(accessChange{UserID: p.User.ID})
	}
	return err
}

// Prevent unbounded accumulation; revoked and expired records may be cleaned after retention.
func (s *Service) cleanup(ctx context.Context) error {
	return s.db.WithContext(ctx).Where("expires_at < ? OR revoked_at < ?", time.Now().UTC().Add(-30*24*time.Hour), time.Now().UTC().Add(-30*24*time.Hour)).Delete(&Session{}).Error
}
