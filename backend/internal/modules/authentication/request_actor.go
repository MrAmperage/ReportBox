package authentication

import (
	"gorm.io/gorm"
	"net/http"
)

// WithRequestActor revalidates the session and grants within the shared access transaction.
// Module callbacks must use tx and must not call another authentication transaction.
func (s *Service) WithRequestActor(r *http.Request, fn func(*gorm.DB, Principal) error) error {
	return s.withActor(withExpectedContext(r.Context(), r.Header.Get(contextHeader)), requestToken(r), fn)
}
