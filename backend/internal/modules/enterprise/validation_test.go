package enterprise

import (
	"errors"
	"strings"
	"testing"
)

func TestNormalizeDetails(t *testing.T) {
	for _, zone := range []string{"UTC", "Asia/Novokuznetsk", "Asia/Yakutsk", "Asia/Vladivostok", "Europe/Helsinki"} {
		got, err := normalizeDetails(Details{Name: "  Разрез  ", Description: " Описание ", Timezone: zone})
		if err != nil || got.Name != "Разрез" || got.Description != "Описание" || got.Timezone != zone {
			t.Fatalf("zone %s: got %+v, err %v", zone, got, err)
		}
	}
	for _, d := range []Details{
		{Name: " ", Timezone: "UTC"}, {Name: strings.Repeat("я", 201), Timezone: "UTC"},
		{Name: "A", Description: strings.Repeat("я", 2001), Timezone: "UTC"},
		{Name: "A", Timezone: ""}, {Name: "A", Timezone: "Local"}, {Name: "A", Timezone: "Mars/Olympus"},
		{Name: "A\x00", Timezone: "UTC"}, {Name: "A", Description: "\x00", Timezone: "UTC"},
	} {
		if _, err := normalizeDetails(d); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected invalid input, got %v", err)
		}
	}
}

func TestNormalizeList(t *testing.T) {
	got, err := normalizeList(ListOptions{})
	if err != nil || got.Limit != 50 {
		t.Fatalf("unexpected default: %+v, %v", got, err)
	}
	if all, err := normalizeList(ListOptions{All: true}); err != nil || !all.All || all.Limit != 0 {
		t.Fatalf("full list: %+v %v", all, err)
	}
	for _, o := range []ListOptions{{Limit: -1}, {Limit: 201}, {Offset: -1}, {All: true, Limit: 1}, {All: true, Offset: 1}} {
		if _, err := normalizeList(o); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected invalid pagination, got %v", err)
		}
	}
}
