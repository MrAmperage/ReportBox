package authentication

import (
	"sync"
	"time"
)

type bucket struct {
	count int
	until time.Time
}
type limiter struct {
	mu        sync.Mutex
	b         map[string]bucket
	nextSweep time.Time
}

func newLimiter() *limiter { return &limiter{b: map[string]bucket{}} }
func (l *limiter) allow(ip, login string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !now.Before(l.nextSweep) {
		for k, b := range l.b {
			if !now.Before(b.until) {
				delete(l.b, k)
			}
		}
		l.nextSweep = now.Add(time.Minute)
	}
	keys := []string{"ip:" + ip, "login:" + login}
	limits := []int{30, 10}
	for i, k := range keys {
		b, ok := l.b[k]
		if !ok && len(l.b) >= 10000 {
			return false
		}
		if now.Before(b.until) && b.count >= limits[i] {
			return false
		}
	}
	for _, k := range keys {
		b := l.b[k]
		if !now.Before(b.until) {
			b = bucket{until: now.Add(time.Minute)}
		}
		b.count++
		l.b[k] = b
	}
	return true
}
