package enterprise

import "gorm.io/gorm"

// WithTransaction returns an enterprise service using the caller's transaction.
// The caller owns commit/rollback; cross-module workflows must use the public API.
func (s *Service) WithTransaction(tx *gorm.DB) *Service {
	return &Service{repo: &repository{db: tx}}
}
