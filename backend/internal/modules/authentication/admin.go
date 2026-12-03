package authentication

import (
	"errors"

	"github.com/google/uuid"
)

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

func validPage(limit, offset int) bool { return limit >= 1 && limit <= 200 && offset >= 0 }
