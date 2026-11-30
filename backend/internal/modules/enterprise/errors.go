package enterprise

import "errors"

var (
	ErrInvalidInput = errors.New("invalid enterprise input")
	ErrNotFound     = errors.New("enterprise not found")
)
