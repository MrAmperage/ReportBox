package sse

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
)

const heartbeat = 15 * time.Second
const recheck = 15 * time.Second
const writeTimeout = 5 * time.Second
const authTimeout = 3 * time.Second
const bufferSize = 128

func (b *Broker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	stop := context.AfterFunc(b.ctx, cancel)
	defer stop()
	if b.ctx.Err() != nil {
		http.Error(w, "unavailable", 503)
		return
	}
	check, finish := context.WithTimeout(ctx, authTimeout)
	p, accessDone, unwatch, err := b.auth.WatchRequest(check, r)
	finish()
	if err != nil {
		if errors.Is(err, authentication.ErrUnauthorized) {
			http.Error(w, "unauthorized", 401)
		} else {
			http.Error(w, "unavailable", 503)
		}
		return
	}
	defer unwatch()
	if !b.reserve(p.User.ID) {
		w.Header().Set("Retry-After", "5")
		http.Error(w, "too many streams", 429)
		return
	}
	defer b.release(p.User.ID)
	aud := audienceFor(p)
	policies := b.auth.Policies()
	sub, err := b.bus.Subscribe(bufferSize, func(e events.Event) bool { return aud.allows(policies, e) })
	if err != nil {
		http.Error(w, "unavailable", 503)
		return
	}
	defer sub.Close()
	rc := http.NewResponseController(w)
	if err := rc.SetWriteDeadline(time.Now().Add(writeTimeout)); err != nil {
		http.Error(w, "streaming unavailable", 500)
		return
	}
	defer rc.SetWriteDeadline(time.Time{})
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	valid := func() bool {
		select {
		case <-ctx.Done():
			return false
		case <-accessDone:
			return false
		case <-sub.Done():
			return false
		default:
			return true
		}
	}
	send := func(frame string) bool {
		if !valid() {
			return false
		}
		if rc.SetWriteDeadline(time.Now().Add(writeTimeout)) != nil {
			return false
		}
		if _, err := fmt.Fprint(w, frame); err != nil {
			return false
		}
		return rc.Flush() == nil
	}
	if !send("retry: 3000\nevent: stream.ready\ndata: {}\n\n") {
		return
	}
	beat := time.NewTicker(heartbeat)
	defer beat.Stop()
	verify := time.NewTicker(recheck)
	defer verify.Stop()
	// A busy queue must not starve the authorization check.
	nextCheck := time.Now().Add(recheck)
	refresh := func() bool {
		check, finish := context.WithTimeout(ctx, authTimeout)
		defer finish()
		current, err := b.auth.StreamPrincipal(check, r)
		if err != nil || !authentication.SameStreamAccess(p, current) {
			return false
		}
		nextCheck = time.Now().Add(recheck)
		return valid()
	}
	for valid() {
		if !time.Now().Before(nextCheck) && !refresh() {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-accessDone:
			return
		case <-sub.Done():
			return
		case <-verify.C:
			if !refresh() {
				return
			}
		case <-beat.C:
			if !send(": heartbeat\n\n") {
				return
			}
		case e := <-sub.Events():
			if !valid() {
				return
			}
			data, ok := project(policies, e)
			if !ok {
				continue
			}
			if !send(fmt.Sprintf("id: %s\nevent: %s\ndata: %s\n\n", e.ID, e.Type, data)) {
				return
			}
		}
	}
}
