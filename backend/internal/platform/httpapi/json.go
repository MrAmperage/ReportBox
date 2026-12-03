// Package httpapi implements transport-only primitives for JSON HTTP APIs.
// Domain error classification and authorization belong to the owning module.
package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
)

var ErrInvalidInput = errors.New("invalid HTTP input")

// DecodeJSON accepts exactly one JSON value with no unknown struct fields.
// The caller chooses its body budget and any additional domain validation.
func DecodeJSON(w http.ResponseWriter, r *http.Request, maxBytes int64, target any) error {
	kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/json" {
		return ErrInvalidInput
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(target) != nil || d.Decode(new(any)) != io.EOF {
		return ErrInvalidInput
	}
	return nil
}

// JSON writes non-cacheable API responses. No body is written for 204.
func JSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if status != http.StatusNoContent {
		_ = json.NewEncoder(w).Encode(value)
	}
}

// Error writes a public, fixed error code, not an internal exception.
func Error(w http.ResponseWriter, status int, code string) {
	JSON(w, status, map[string]string{"error": code})
}
