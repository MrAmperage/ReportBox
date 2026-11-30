package enterprise

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

type fakeStore struct{ rows map[uuid.UUID]Enterprise }

func (f *fakeStore) create(_ context.Context, e Enterprise) (Enterprise, error) {
	f.rows[e.ID] = e
	return e, nil
}
func (f *fakeStore) get(_ context.Context, id uuid.UUID) (Enterprise, error) {
	e, ok := f.rows[id]
	if !ok {
		return Enterprise{}, ErrNotFound
	}
	return e, nil
}
func (f *fakeStore) list(_ context.Context, o ListOptions) ([]Enterprise, error) {
	items := []Enterprise{}
	for _, e := range f.rows {
		if o.IsActive == nil || e.IsActive == *o.IsActive {
			items = append(items, e)
		}
	}
	return items, nil
}
func (f *fakeStore) update(ctx context.Context, id uuid.UUID, d Details) (Enterprise, error) {
	e, err := f.get(ctx, id)
	if err != nil {
		return Enterprise{}, err
	}
	e.Name, e.Description, e.Timezone = d.Name, d.Description, d.Timezone
	f.rows[id] = e
	return e, nil
}
func (f *fakeStore) setActive(ctx context.Context, id uuid.UUID, active bool) (Enterprise, error) {
	e, err := f.get(ctx, id)
	if err != nil {
		return Enterprise{}, err
	}
	e.IsActive = active
	f.rows[id] = e
	return e, nil
}

func TestServiceLifecycle(t *testing.T) {
	ctx := context.Background()
	f := &fakeStore{rows: map[uuid.UUID]Enterprise{}}
	s := &Service{repo: f}
	e, err := s.Create(ctx, Details{Name: " Разрез ", Timezone: "Asia/Novokuznetsk"})
	if err != nil || e.ID == uuid.Nil || !e.IsActive || e.Name != "Разрез" || e.CreatedAt.IsZero() || e.CreatedAt.Location() != time.UTC {
		t.Fatalf("create failed: %+v %v", e, err)
	}
	e2, err := s.Create(ctx, Details{Name: "Разрез", Timezone: "UTC"})
	if err != nil || e2.ID == e.ID {
		t.Fatal("same name must be allowed with distinct IDs")
	}
	e, err = s.Deactivate(ctx, e.ID)
	if err != nil || e.IsActive {
		t.Fatal("deactivate failed")
	}
	e, err = s.Update(ctx, e.ID, Details{Name: "Новое", Timezone: "UTC"})
	if err != nil || e.IsActive || e.Name != "Новое" {
		t.Fatal("update changed activity or failed")
	}
	active := false
	items, err := s.List(ctx, ListOptions{IsActive: &active})
	if err != nil || len(items) != 1 || items[0].ID != e.ID {
		t.Fatal("filter failed")
	}
	e, err = s.Activate(ctx, e.ID)
	if err != nil || !e.IsActive {
		t.Fatal("activate failed")
	}
	if _, err = s.GetByID(ctx, uuid.Nil); !errors.Is(err, ErrInvalidInput) {
		t.Fatal("missing ID validation")
	}
	if _, err = s.GetByID(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatal("missing not-found error")
	}
	if _, err = s.Update(ctx, e.ID, Details{}); !errors.Is(err, ErrInvalidInput) {
		t.Fatal("missing update validation")
	}
	if _, err = s.Create(ctx, Details{}); !errors.Is(err, ErrInvalidInput) || len(f.rows) != 2 {
		t.Fatal("invalid input persisted")
	}
}
