package schemas

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"github.com/MrAmperage/ReportBox/backend/internal/platform/accesspolicy"
	"github.com/google/uuid"
)

// Only the access policy and reserved reference property are understood here.
// Presentation properties are opaque JSON, interpreted by the client.
func textOK(s string) bool {
	return strings.TrimSpace(s) != "" && utf8.ValidString(s) && utf8.RuneCountInString(s) <= 200 && !strings.ContainsRune(s, 0)
}

type documentInfo struct {
	Source     string
	Scope      string
	Policy     accesspolicy.Source
	References []uuid.UUID
}

func inspect(policies *accesspolicy.Catalog, raw json.RawMessage) (documentInfo, error) {
	out, err := inspectDocument(raw)
	if err != nil {
		return out, err
	}
	var ok bool
	out.Policy, ok = policies.Source(out.Source, out.Scope)
	if !ok {
		return out, fmt.Errorf("invalid configuration document")
	}
	return out, nil
}

// Reference scanning is independent of the current registered source catalog.
// A removed source must not prevent deletion of unrelated valid documents.
func inspectDocument(raw json.RawMessage) (documentInfo, error) {
	invalid := fmt.Errorf("invalid configuration document")
	var out documentInfo
	if len(raw) == 0 || !utf8.Valid(raw) {
		return out, invalid
	}
	var root map[string]any
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	dec.UseNumber()
	if dec.Decode(&root) != nil || root == nil || dec.Decode(new(any)) != io.EOF {
		return out, invalid
	}
	out.Source, _ = root["source"].(string)
	if rawScope, exists := root["scope"]; exists {
		var ok bool
		out.Scope, ok = rawScope.(string)
		if !ok || out.Scope != "organization" {
			return out, invalid
		}
	}
	if out.Source == "" {
		return out, invalid
	}
	seen := map[uuid.UUID]bool{}
	var visit func(any, int) error
	visit = func(v any, depth int) error {
		if depth > 64 {
			return invalid
		}
		switch n := v.(type) {
		case map[string]any:
			for k, x := range n {
				if strings.ContainsRune(k, 0) {
					return invalid
				}
				if k == "schemaId" {
					s, ok := x.(string)
					id, e := uuid.Parse(s)
					if !ok || e != nil || id == uuid.Nil || id.String() != strings.ToLower(s) {
						return invalid
					}
					if !seen[id] {
						seen[id] = true
						out.References = append(out.References, id)
						if len(out.References) > 256 {
							return invalid
						}
					}
				} else if err := visit(x, depth+1); err != nil {
					return err
				}
			}
		case []any:
			for _, x := range n {
				if err := visit(x, depth+1); err != nil {
					return err
				}
			}
		case string:
			if strings.ContainsRune(n, 0) {
				return invalid
			}
		}
		return nil
	}
	if err := visit(root, 0); err != nil {
		return out, err
	}
	return out, nil
}
