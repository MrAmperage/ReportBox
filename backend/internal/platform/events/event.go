package events

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"time"
)

var ErrInvalidEvent = errors.New("invalid event")
var ErrClosed = errors.New("event bus closed")
var ErrCapacity = errors.New("event bus capacity exceeded")
var namePattern = regexp.MustCompile(`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`)

// Scope IDs are canonical UUID strings, or empty when not applicable.
// Empty does NOT grant public access; the transport must apply an explicit policy.
type Scope struct{ EnterpriseID, UserID string }

// Event is an immutable value: Data is a JSON string, not a mutable slice or map.
type Event struct {
	ID        string
	Type      string
	Scope     Scope
	CreatedAt time.Time
	Data      string
}

const MaxPayloadBytes = 64 << 10

func newEvent(kind string, scope Scope, payload any) (Event, error) {
	if len(kind) > 120 || !namePattern.MatchString(kind) {
		return Event{}, ErrInvalidEvent
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return Event{}, err
	}
	if len(data) > MaxPayloadBytes {
		return Event{}, ErrInvalidEvent
	}
	var b [16]byte
	if _, err = rand.Read(b[:]); err != nil {
		return Event{}, err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	v := hex.EncodeToString(b[:])
	id := v[:8] + "-" + v[8:12] + "-" + v[12:16] + "-" + v[16:20] + "-" + v[20:]
	return Event{ID: id, Type: kind, Scope: scope, CreatedAt: time.Now().UTC(), Data: string(data)}, nil
}
