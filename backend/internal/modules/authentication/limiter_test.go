package authentication

import (
	"testing"
	"time"
)

func TestLimiter(t *testing.T) {
	l := newLimiter()
	now := time.Now()
	for i := 0; i < 10; i++ {
		if !l.allow("127.0.0.1", "user", now) {
			t.Fatal("early block")
		}
	}
	if l.allow("127.0.0.2", "user", now) {
		t.Fatal("exact login limit bypass")
	}
	if !l.allow("127.0.0.2", "USER", now) {
		t.Fatal("different case account incorrectly blocked")
	}
	if !l.allow("127.0.0.2", "other", now) {
		t.Fatal("unrelated login blocked")
	}
	if !l.allow("127.0.0.1", "user", now.Add(time.Minute)) {
		t.Fatal("did not expire")
	}
}

func TestLimiterIPAcrossCaseVariants(t *testing.T) {
	l := newLimiter()
	now := time.Now()
	for _, login := range []string{"user", "User", "USER"} {
		for i := 0; i < 10; i++ {
			if !l.allow("127.0.0.1", login, now) {
				t.Fatal("independent login limit blocked early")
			}
		}
	}
	if l.allow("127.0.0.1", "uSeR", now) {
		t.Fatal("case variants bypassed IP limit")
	}
	if !l.allow("127.0.0.2", "uSeR", now) {
		t.Fatal("unrelated IP and login blocked")
	}
}
