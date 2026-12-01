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

func TestStaticCache(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "media"), 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"index.html", "main-ABCDEFG2.js", "chunk-87654321.js", "styles-A1B2C3D4.css", "media/login-background-1234ABCD.svg", "plain.js", "media/plain.svg", "manifest.json"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		path, cache string
		status      int
	}{
		{"/", "no-cache", 200}, {"/login", "no-cache", 200}, {"/index.html", "no-cache", 200},
		{"/main-ABCDEFG2.js", "public, max-age=31536000, immutable", 200},
		{"/chunk-87654321.js", "public, max-age=31536000, immutable", 200},
		{"/styles-A1B2C3D4.css", "public, max-age=31536000, immutable", 200},
		{"/media/login-background-1234ABCD.svg", "public, max-age=31536000, immutable", 200},
		{"/plain.js", "no-cache", 200}, {"/media/plain.svg", "no-cache", 200}, {"/manifest.json", "no-cache", 200},
		{"/missing-ABCDEFG2.js", "", 404}, {"/api/thing-ABCDEFG2.js", "", 404},
	} {
		for _, method := range []string{"GET", "HEAD"} {
			r := httptest.NewRequest(method, tc.path, nil)
			r.Header.Set("Accept", "text/html")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.status || w.Header().Get("Cache-Control") != tc.cache {
				t.Errorf("%s %s: got %d %q, want %d %q", method, tc.path, w.Code, w.Header().Get("Cache-Control"), tc.status, tc.cache)
			}
		}
	}
}
