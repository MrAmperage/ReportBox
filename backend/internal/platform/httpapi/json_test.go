package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecodeJSON(t *testing.T) {
	for _, c := range []struct {
		name, kind, body string
		max              int64
		want             bool
	}{
		{"valid", "application/json", `{"name":"x"}`, 64, true},
		{"parameters", "application/json; charset=utf-8", `{"name":"x"}`, 64, true},
		{"unknown field", "application/json", `{"extra":1}`, 64, false},
		{"trailing", "application/json", `{} {}`, 64, false},
		{"wrong type", "text/plain", `{}`, 64, false},
		{"malformed", "application/json", `{`, 64, false},
		{"too large", "application/json", `{"name":"x"}`, 4, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(c.body))
			req.Header.Set("Content-Type", c.kind)
			var value struct {
				Name string `json:"name"`
			}
			if got := DecodeJSON(httptest.NewRecorder(), req, c.max, &value) == nil; got != c.want {
				t.Fatalf("valid=%t, want %t", got, c.want)
			}
		})
	}
}
func TestJSONResponses(t *testing.T) {
	for _, c := range []struct {
		status int
		body   string
	}{{200, "{\"error\":\"test\"}\n"}, {204, ""}} {
		w := httptest.NewRecorder()
		JSON(w, c.status, map[string]string{"error": "test"})
		if w.Code != c.status || w.Body.String() != c.body || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Content-Type") != "application/json" {
			t.Fatalf("unexpected response: %d %q %v", w.Code, w.Body.String(), w.Header())
		}
	}
}
