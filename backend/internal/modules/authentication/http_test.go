package authentication

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCSRF(t *testing.T) {
	s := Service{settings: settings{secure: true}}
	h := s.CSRF(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, tc := range []struct {
		method, origin, header, fetch string
		want                          int
	}{{"GET", "", "", "", 204}, {"POST", "", "", "", 403}, {"POST", "https://evil.invalid", "1", "", 403}, {"POST", "https://reportbox.test", "1", "cross-site", 403}, {"POST", "https://reportbox.test", "1", "same-origin", 204}, {"DELETE", "", "1", "", 204}} {
		r := httptest.NewRequest(tc.method, "https://reportbox.test/api/auth/logout", nil)
		r.Header.Set("Origin", tc.origin)
		r.Header.Set(csrfHeader, tc.header)
		r.Header.Set("Sec-Fetch-Site", tc.fetch)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%+v got %d", tc, w.Code)
		}
	}
}

func TestCookiePersistence(t *testing.T) {
	s := Service{settings: settings{secure: true}}
	for _, tc := range []struct {
		remember, clear bool
		maxAge          int
	}{{false, false, 0}, {true, false, 86400}, {false, true, -1}, {true, true, -1}} {
		w := httptest.NewRecorder()
		s.cookie(w, "token", tc.clear, tc.remember)
		cookies := w.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal("expected exactly one session cookie")
		}
		c := cookies[0]
		if c.MaxAge != tc.maxAge || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Domain != "" || c.Path != "/" {
			t.Fatalf("unexpected cookie: %+v", c)
		}
		if !tc.clear && (c.Expires.IsZero() == tc.remember || c.Value != "token") {
			t.Fatal("unexpected active cookie")
		}
		if tc.clear && (c.Value != "" || c.Expires.IsZero()) {
			t.Fatal("cookie not cleared")
		}
	}
}

func TestDictionaryPagination(t *testing.T) {
	for _, tc := range []struct {
		query         string
		limit, offset int
		valid         bool
	}{
		{"", -1, 0, true}, {"?isActive=true", -1, 0, true}, {"?limit=100&offset=2", 100, 2, true},
		{"?offset=1", 50, 1, true}, {"?limit=-1", 0, 0, false}, {"?limit=201", 0, 0, false}, {"?offset=-1", 0, 0, false},
	} {
		l, o, err := pagination(httptest.NewRequest("GET", "http://localhost/api/enterprises"+tc.query, nil))
		if (err == nil) != tc.valid || tc.valid && (l != tc.limit || o != tc.offset) {
			t.Fatalf("%+v: %d %d %v", tc, l, o, err)
		}
	}
}
