// Package clientip determines a client address without blindly trusting proxy headers.
package clientip

import (
	"context"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

type contextKey struct{}

func peer(r *http.Request) (netip.Addr, bool) {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, err := netip.ParseAddr(host)
	if err != nil || addr.Zone() != "" {
		return netip.Addr{}, false
	}
	return addr.Unmap(), true
}

func trusted(addr netip.Addr, proxies []netip.Prefix) bool {
	for _, p := range proxies {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// resolve walks X-Forwarded-For from the nearest proxy to the first untrusted
// hop. A trusted proxy must overwrite the header or append the actual peer IP.
// Malformed or excessive headers fall back to the TCP peer, not attacker input.
func resolve(r *http.Request, proxies []netip.Prefix) string {
	addr, ok := peer(r)
	if !ok {
		return "unknown"
	}
	fallback := addr.String()
	if !trusted(addr, proxies) {
		return fallback
	}
	header := strings.Join(r.Header.Values("X-Forwarded-For"), ",")
	if header == "" || len(header) > 4096 {
		return fallback
	}
	parts := strings.Split(header, ",")
	if len(parts) > 32 {
		return fallback
	}
	// Validate the entire chain before using any part of it.
	chain := make([]netip.Addr, len(parts))
	for i, part := range parts {
		hop, err := netip.ParseAddr(strings.TrimSpace(part))
		if err != nil || hop.Zone() != "" {
			return fallback
		}
		chain[i] = hop.Unmap()
	}
	for i := len(chain) - 1; i >= 0; i-- {
		if !trusted(chain[i], proxies) {
			return chain[i].String()
		}
	}
	// No identifiable untrusted client hop.
	return fallback
}

// Middleware leaves the original RemoteAddr intact for other consumers.
func Middleware(proxies []netip.Prefix) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), contextKey{}, resolve(r, proxies))
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// FromRequest also works for direct unit-test handlers without middleware.
func FromRequest(r *http.Request) string {
	if ip, ok := r.Context().Value(contextKey{}).(string); ok {
		return ip
	}
	return resolve(r, nil)
}
