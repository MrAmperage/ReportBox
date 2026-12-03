// Package accesspolicy builds an immutable server-side catalog of trusted
// schema sources and browser notification policies. It contains no domain rules.
package accesspolicy

import (
	"fmt"
	"regexp"
)

type Source struct {
	Key, Scope, Permission string
	Global, RelatedOnly    bool
}

func (s Source) ReaderEvent() string {
	name := "schema." + s.Key
	if s.Scope != "" {
		name += "." + s.Scope
	}
	return name + ".changed"
}

func (s Source) AllowsRead(system, tenant, management, read bool) bool {
	return system && !tenant && (management || s.Global && read) || tenant && !system && !s.Global && read
}

type Audience uint8

const (
	Global Audience = iota + 1
	Enterprise
	GlobalForEnterprise
	SharedGlobal
	SharedEnterprise
	Authenticated
)

type Event struct {
	Name, Permission string
	Audience         Audience
	// Only Authenticated notifications have a fixed, non-secret UUID and empty scope.
	FixedID string
}

type sourceKey struct{ key, scope string }
type Catalog struct {
	sources map[sourceKey]Source
	events  map[string]Event
}

var sourcePattern = regexp.MustCompile(`^[a-z][a-z0-9]*$`)
var eventPattern = regexp.MustCompile(`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`)
var idPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// New validates all contributions against the actual permission catalog.
// A duplicate source/event, unknown grant, or scope mismatch fails startup.
func New(sources []Source, events []Event, permissions map[string]bool) (*Catalog, error) {
	c := &Catalog{sources: make(map[sourceKey]Source), events: make(map[string]Event)}
	add := func(e Event) error {
		if len(e.Name) > 120 || !eventPattern.MatchString(e.Name) || e.Name == "stream.ready" {
			return fmt.Errorf("invalid notification policy: %q", e.Name)
		}
		if _, ok := c.events[e.Name]; ok {
			return fmt.Errorf("duplicate notification policy: %s", e.Name)
		}
		if e.Audience == Authenticated {
			if e.Permission != "" || !idPattern.MatchString(e.FixedID) || e.FixedID == "00000000-0000-0000-0000-000000000000" {
				return fmt.Errorf("invalid authenticated notification: %s", e.Name)
			}
		} else {
			global, ok := permissions[e.Permission]
			if !ok || e.Permission == "" || e.FixedID != "" || e.Audience < Global || e.Audience > SharedEnterprise || global != (e.Audience == Global || e.Audience == GlobalForEnterprise || e.Audience == SharedGlobal) {
				return fmt.Errorf("invalid notification permission or audience: %s", e.Name)
			}
		}
		c.events[e.Name] = e
		return nil
	}
	for _, s := range sources {
		key := sourceKey{s.Key, s.Scope}
		global, ok := permissions[s.Permission]
		if !sourcePattern.MatchString(s.Key) || !ok || s.Permission == "" || s.Global != global || (s.Scope != "" && s.Scope != "organization") || (s.Scope == "organization" && (!s.RelatedOnly || !s.Global)) || (s.Scope == "" && s.RelatedOnly) {
			return nil, fmt.Errorf("invalid schema source policy: %s/%s", s.Key, s.Scope)
		}
		if _, ok := c.sources[key]; ok {
			return nil, fmt.Errorf("duplicate schema source policy: %s/%s", s.Key, s.Scope)
		}
		c.sources[key] = s
		audience := SharedEnterprise
		if s.Global {
			audience = SharedGlobal
		}
		if err := add(Event{Name: s.ReaderEvent(), Permission: s.Permission, Audience: audience}); err != nil {
			return nil, err
		}
	}
	for _, e := range events {
		if err := add(e); err != nil {
			return nil, err
		}
	}
	return c, nil
}

func (c *Catalog) Source(key, scope string) (Source, bool) {
	if c == nil {
		return Source{}, false
	}
	s, ok := c.sources[sourceKey{key, scope}]
	return s, ok
}
func (c *Catalog) Event(name string) (Event, bool) {
	if c == nil {
		return Event{}, false
	}
	e, ok := c.events[name]
	return e, ok
}
