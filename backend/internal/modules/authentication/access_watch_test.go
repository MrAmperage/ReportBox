package authentication

import (
	"errors"
	"github.com/google/uuid"
	"testing"
)

func TestAccessWatch(t *testing.T) {
	var w accessWatch
	a, b := uuid.New(), uuid.New()
	role := uuid.New()
	user := uuid.New()
	session := uuid.New()
	v := w.version()
	x, closeX, err := w.subscribe(v, accessIdentity{EnterpriseID: a, RoleID: role, UserID: user, SessionID: session})
	if err != nil {
		t.Fatal(err)
	}
	defer closeX()
	y, closeY, err := w.subscribe(v, accessIdentity{EnterpriseID: b})
	if err != nil {
		t.Fatal(err)
	}
	defer closeY()
	w.invalidate(accessChange{RoleID: role})
	select {
	case <-x:
	default:
		t.Fatal("affected role not invalidated")
	}
	select {
	case <-y:
		t.Fatal("unrelated enterprise invalidated")
	default:
	}
	if _, _, err = w.subscribe(v, accessIdentity{}); !errors.Is(err, ErrAccessChanged) {
		t.Fatal(err)
	}
	w.invalidate(accessChange{EnterpriseID: b})
	select {
	case <-y:
	default:
		t.Fatal("enterprise not invalidated")
	}
}
