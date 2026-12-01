package enterprise

import (
	"fmt"
	"strings"
	"time"
	_ "time/tzdata" // Ensure IANA zones exist even in a minimal runtime image.
	"unicode/utf8"
)

// Details contains editable attributes shared by creation and update.
type Details struct {
	Name        string
	Description string
	Timezone    string
}

func normalizeDetails(d Details) (Details, error) {
	d.Name = strings.TrimSpace(d.Name)
	d.Description = strings.TrimSpace(d.Description)
	d.Timezone = strings.TrimSpace(d.Timezone)
	if !utf8.ValidString(d.Name) || d.Name == "" || utf8.RuneCountInString(d.Name) > 200 || strings.ContainsRune(d.Name, 0) {
		return Details{}, fmt.Errorf("%w: name must contain 1 to 200 characters", ErrInvalidInput)
	}
	if !utf8.ValidString(d.Description) || utf8.RuneCountInString(d.Description) > 2000 || strings.ContainsRune(d.Description, 0) {
		return Details{}, fmt.Errorf("%w: description must contain at most 2000 characters", ErrInvalidInput)
	}
	if d.Timezone == "" || d.Timezone == "Local" || len(d.Timezone) > 128 || strings.ContainsRune(d.Timezone, 0) || !utf8.ValidString(d.Timezone) {
		return Details{}, fmt.Errorf("%w: an explicit IANA timezone is required", ErrInvalidInput)
	}
	if _, err := time.LoadLocation(d.Timezone); err != nil {
		return Details{}, fmt.Errorf("%w: unknown IANA timezone", ErrInvalidInput)
	}
	return d, nil
}

// ListOptions supports a complete dictionary or explicit offset pagination.
// A nil IsActive includes both active and inactive enterprises.
type ListOptions struct {
	All      bool
	Limit    int
	Offset   int
	IsActive *bool
}

func normalizeList(o ListOptions) (ListOptions, error) {
	if o.All {
		if o.Limit != 0 || o.Offset != 0 {
			return ListOptions{}, fmt.Errorf("%w: all conflicts with pagination", ErrInvalidInput)
		}
		return o, nil
	}
	if o.Limit == 0 {
		o.Limit = 50
	}
	if o.Limit < 1 || o.Limit > 200 || o.Offset < 0 {
		return ListOptions{}, fmt.Errorf("%w: invalid pagination", ErrInvalidInput)
	}
	return o, nil
}
