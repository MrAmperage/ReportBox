package authentication

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"sync"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

var ErrAccessChanged = errors.New("access changed during subscription")

type accessIdentity struct{ SessionID, UserID, RoleID, EnterpriseID uuid.UUID }
type accessChange struct{ SessionID, UserID, RoleID, EnterpriseID uuid.UUID }

func identity(p Principal) accessIdentity {
	a := accessIdentity{SessionID: p.SessionID, UserID: p.User.ID, RoleID: p.Role.ID}
	if eid := p.EffectiveEnterpriseID(); eid != nil {
		a.EnterpriseID = *eid
	}
	return a
}
func (c accessChange) matches(a accessIdentity) bool {
	return c.SessionID != uuid.Nil && c.SessionID == a.SessionID || c.UserID != uuid.Nil && c.UserID == a.UserID || c.RoleID != uuid.Nil && c.RoleID == a.RoleID || c.EnterpriseID != uuid.Nil && c.EnterpriseID == a.EnterpriseID
}

type accessWatch struct {
	mu       sync.Mutex
	revision uint64
	subs     map[chan struct{}]accessIdentity
}

func (w *accessWatch) version() uint64 { w.mu.Lock(); defer w.mu.Unlock(); return w.revision }
func (w *accessWatch) subscribe(v uint64, a accessIdentity) (<-chan struct{}, func(), error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if v != w.revision {
		return nil, nil, ErrAccessChanged
	}
	if w.subs == nil {
		w.subs = make(map[chan struct{}]accessIdentity)
	}
	c := make(chan struct{})
	w.subs[c] = a
	return c, func() {
		w.mu.Lock()
		defer w.mu.Unlock()
		if _, ok := w.subs[c]; ok {
			delete(w.subs, c)
			close(c)
		}
	}, nil
}
func (w *accessWatch) invalidate(c accessChange) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.revision++
	for ch, a := range w.subs {
		if c.matches(a) {
			delete(w.subs, ch)
			close(ch)
		}
	}
}

// StreamPrincipal reads current access with a shared advisory lock; auth mutations
// take the exclusive lock. No LastActivityAt write for heartbeat-only traffic.
func (s *Service) StreamPrincipal(ctx context.Context, r *http.Request) (Principal, error) {
	var p Principal
	hash := tokenHash(requestToken(r))
	if hash == "" {
		return p, ErrUnauthorized
	}
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT pg_advisory_xact_lock_shared(?)", int64(721905611)).Error; err != nil {
			return err
		}
		var err error
		p, err = s.resolve(tx, hash)
		if err != nil {
			return err
		}
		return checkRequestContext(withExpectedContext(ctx, r.URL.Query().Get("context")), p)
	})
	return p, err
}

// WatchRequest registers a race-checked stream access snapshot. Cancel MUST be called.
func (s *Service) WatchRequest(ctx context.Context, r *http.Request) (Principal, <-chan struct{}, func(), error) {
	v := s.access.version()
	p, err := s.StreamPrincipal(ctx, r)
	if err != nil {
		return Principal{}, nil, nil, err
	}
	done, cancel, err := s.access.subscribe(v, identity(p))
	return p, done, cancel, err
}

// SameStreamAccess compares identity and effective grants, not incidental timestamps.
func SameStreamAccess(a, b Principal) bool {
	return identity(a) == identity(b) && a.Role.Kind == b.Role.Kind && slices.Equal(a.Permissions, b.Permissions)
}
