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
		t.Fatal("login limit bypass")
	}
	if !l.allow("127.0.0.2", "other", now) {
		t.Fatal("unrelated login blocked")
	}
	if !l.allow("127.0.0.1", "user", now.Add(time.Minute)) {
		t.Fatal("did not expire")
	}
}
