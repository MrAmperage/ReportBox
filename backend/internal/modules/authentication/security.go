package authentication

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

var (
	ErrInvalid          = errors.New("invalid input")
	ErrUnauthorized     = errors.New("invalid credentials or session")
	ErrForbidden        = errors.New("forbidden")
	ErrNotFound         = errors.New("not found")
	ErrConflict         = errors.New("conflict")
	ErrRateLimited      = errors.New("too many requests")
	ErrPasswordTooShort = fmt.Errorf("%w: password too short", ErrInvalid)
	ErrPasswordTooLong  = fmt.Errorf("%w: password too long", ErrInvalid)
	ErrPasswordInvalid  = fmt.Errorf("%w: invalid password characters", ErrInvalid)
)

func normalizeLogin(v string) (string, error) {
	v = strings.TrimSpace(v)
	if len(v) < 3 || len(v) > 100 {
		return "", ErrInvalid
	}
	for _, r := range v {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '.' || r == '_' || r == '-' || r == '@') {
			return "", ErrInvalid
		}
	}
	return v, nil
}
func validText(v string, n int) bool {
	return utf8.ValidString(v) && utf8.RuneCountInString(v) <= n && !strings.ContainsRune(v, 0)
}
func validatePassword(v string) error {
	if !utf8.ValidString(v) || strings.ContainsRune(v, 0) {
		return ErrPasswordInvalid
	}
	if utf8.RuneCountInString(v) < 4 {
		return ErrPasswordTooShort
	}
	if len(v) > 1024 {
		return ErrPasswordTooLong
	}
	return nil
}

const passwordPrefix = "$argon2id$v=19$m=65536,t=3,p=1$"

func hashPassword(v string) (string, error) {
	if err := validatePassword(v); err != nil {
		return "", err
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hash := argon2.IDKey([]byte(v), salt, 3, 65536, 1, 32)
	return passwordPrefix + base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(hash), nil
}
func verifyPassword(v, h string) bool {
	if len(v) > 1024 || !strings.HasPrefix(h, passwordPrefix) {
		return false
	}
	p := strings.Split(strings.TrimPrefix(h, passwordPrefix), "$")
	if len(p) != 2 {
		return false
	}
	salt, e := base64.RawStdEncoding.DecodeString(p[0])
	expected, e2 := base64.RawStdEncoding.DecodeString(p[1])
	if e != nil || e2 != nil || len(salt) != 16 || len(expected) != 32 {
		return false
	}
	actual := argon2.IDKey([]byte(v), salt, 3, 65536, 1, 32)
	return subtle.ConstantTimeCompare(actual, expected) == 1
}
func newToken() (string, string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", err
	}
	v := base64.RawURLEncoding.EncodeToString(b)
	return v, tokenHash(v), nil
}
func tokenHash(v string) string {
	b, e := base64.RawURLEncoding.DecodeString(v)
	if e != nil || len(b) != 32 || base64.RawURLEncoding.EncodeToString(b) != v {
		return ""
	}
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
