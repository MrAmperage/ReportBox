package clientip

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
)

func TestResolve(t *testing.T) {
	proxies := []netip.Prefix{netip.MustParsePrefix("10.0.0.1/32"), netip.MustParsePrefix("10.0.0.2/32"), netip.MustParsePrefix("2001:db8::1/128")}
	for _, tc := range []struct {
		name, peer, header, want string
		noTrust                  bool
	}{
		{"direct ignores spoof", "192.0.2.1:2345", "203.0.113.7", "192.0.2.1", false},
		{"disabled", "10.0.0.1:123", "203.0.113.7", "10.0.0.1", true},
		{"trusted single", "10.0.0.1:123", "203.0.113.7", "203.0.113.7", false},
		{"rightmost untrusted", "10.0.0.1:123", "198.51.100.8, 203.0.113.7, 10.0.0.2", "203.0.113.7", false},
		{"malformed", "10.0.0.1:123", "bad, 203.0.113.7", "10.0.0.1", false},
		{"all trusted", "10.0.0.1:123", "10.0.0.2", "10.0.0.1", false},
		{"missing", "10.0.0.1:123", "", "10.0.0.1", false},
		{"oversize", "10.0.0.1:123", strings.Repeat("1", 4097), "10.0.0.1", false},
		{"too many", "10.0.0.1:123", strings.Repeat("10.0.0.2,", 32) + "203.0.113.7", "10.0.0.1", false},
		{"ipv6", "[2001:db8::1]:123", "2001:db8::2", "2001:db8::2", false},
		{"mapped peer", "[::ffff:10.0.0.1]:123", "::ffff:203.0.113.7", "203.0.113.7", false},
		{"invalid peer", "invalid", "203.0.113.7", "unknown", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", "/", nil)
			r.RemoteAddr = tc.peer
			r.Header.Set("X-Forwarded-For", tc.header)
			r.Header.Set("X-Real-IP", "192.0.2.99")
			r.Header.Set("Forwarded", "for=192.0.2.99")
			p := proxies
			if tc.noTrust {
				p = nil
			}
			Middleware(p)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if got := FromRequest(r); got != tc.want {
					t.Errorf("got %s, want %s", got, tc.want)
				}
				if r.RemoteAddr != tc.peer {
					t.Error("modified transport peer")
				}
			})).ServeHTTP(httptest.NewRecorder(), r)
		})
	}
}

func TestMultipleHeaders(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "10.0.0.1:123"
	r.Header.Add("X-Forwarded-For", "198.51.100.1, 203.0.113.9")
	r.Header.Add("X-Forwarded-For", "10.0.0.2")
	if got := resolve(r, []netip.Prefix{netip.MustParsePrefix("10.0.0.1/32"), netip.MustParsePrefix("10.0.0.2/32")}); got != "203.0.113.9" {
		t.Fatal(got)
	}
	if got := FromRequest(r); got != "10.0.0.1" {
		t.Fatal(got)
	}
}
