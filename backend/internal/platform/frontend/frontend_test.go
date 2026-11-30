package frontend

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestSPA(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("SPA"), 0600); err != nil {
		t.Fatal(err)
	}
	h, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		path, accept string
		status       int
	}{{"/", "text/html", 200}, {"/transport/42", "text/html", 200}, {"/api/missing", "text/html", 404}, {"/health/unknown", "text/html", 404}, {"/assets/nope", "text/html", 404}, {"/missing.js", "text/html", 404}, {"/missing", "application/json", 404}} {
		r := httptest.NewRequest("GET", tc.path, nil)
		r.Header.Set("Accept", tc.accept)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Errorf("%s got %d want %d", tc.path, w.Code, tc.status)
		}
	}
}
