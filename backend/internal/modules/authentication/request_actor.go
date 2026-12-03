package authentication

import (
	"gorm.io/gorm"
	"net/http"
)

// WithRequestActor revalidates the session and grants within the exclusive access transaction.
// Module callbacks must use tx and must not call another authentication transaction.
func (s *Service) WithRequestActor(r *http.Request, fn func(*gorm.DB, Principal) error) error {
	return s.withActor(withExpectedContext(r.Context(), r.Header.Get(contextHeader)), requestToken(r), fn)
}

// WithRequestReader is for GET/HEAD handlers with read-only domain callbacks.
// The shared access lock prevents concurrent changes to the authorization snapshot.
// Use WithRequestActor for every mutation; never start another auth transaction in the callback.
func (s *Service) WithRequestReader(r *http.Request, fn func(*gorm.DB, Principal) error) error {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return ErrInvalid
	}
	return s.withReader(withExpectedContext(r.Context(), r.Header.Get(contextHeader)), requestToken(r), fn)
}
