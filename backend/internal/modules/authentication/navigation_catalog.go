package authentication

import "sort"

// PermissionMetadata is the catalog of possible grants, not any user's grants.
// A caller must authorize catalog disclosure separately.
type PermissionMetadata struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Global bool   `json:"global"`
}

func (s *Service) PermissionCatalog() []PermissionMetadata {
	out := make([]PermissionMetadata, 0, len(s.catalog))
	for _, d := range s.catalog {
		out = append(out, PermissionMetadata{ID: d.Code, Name: d.Name, Global: d.Global})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
