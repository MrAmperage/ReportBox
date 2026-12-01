package frontend

import (
	"fmt"
	"net/http"
	"os"
	"path"
	"regexp"
	"strings"
)

// New serves build files from disk. Only HTML navigation can fall back to index.html.
func New(dir string) (http.Handler, error) {
	if dir == "" {
		return http.NotFoundHandler(), nil
	}
	fs := os.DirFS(dir)
	index, err := fs.Open("index.html")
	if err != nil {
		return nil, fmt.Errorf("frontend index: %w", err)
	}
	info, err := index.Stat()
	_ = index.Close()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("frontend index must be a regular file")
	}
	files := http.FileServer(http.FS(fs))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", 405)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}
		for _, prefix := range []string{"api", "events", "health", "metrics"} {
			if name == prefix || strings.HasPrefix(name, prefix+"/") {
				http.NotFound(w, r)
				return
			}
		}
		f, err := fs.Open(name)
		if err == nil {
			info, statErr := f.Stat()
			_ = f.Close()
			if statErr == nil && info.Mode().IsRegular() {
				w.Header().Set("Cache-Control", cacheControl(name))
				if name == "index.html" {
					serveIndex(w, r, dir)
					return
				}
				files.ServeHTTP(w, r)
				return
			}
		}
		if path.Ext(name) != "" || name == "assets" || strings.HasPrefix(name, "assets/") || !strings.Contains(r.Header.Get("Accept"), "text/html") {
			http.NotFound(w, r)
			return
		}
		serveIndex(w, r, dir)
	}), nil
}
func serveIndex(w http.ResponseWriter, r *http.Request, dir string) {
	w.Header().Set("Cache-Control", "no-cache")
	f, err := os.Open(dir + string(os.PathSeparator) + "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		http.Error(w, "frontend unavailable", 500)
		return
	}
	http.ServeContent(w, r, "index.html", info.ModTime(), f)
}

// Angular's esbuild production output uses a hyphen and an eight-character
// uppercase hash. Restrict immutable caching to built scripts/styles and media
// under the builder's output directory; the SPA entry point always revalidates.
var hashedBundle = regexp.MustCompile(`^[A-Za-z0-9._-]+-[A-Z0-9]{8}\.(js|css)$`)
var hashedMedia = regexp.MustCompile(`^media/[A-Za-z0-9._-]+-[A-Z0-9]{8}\.(svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf)$`)

func cacheControl(name string) string {
	if hashedBundle.MatchString(name) || hashedMedia.MatchString(name) {
		return "public, max-age=31536000, immutable"
	}
	return "no-cache"
}
