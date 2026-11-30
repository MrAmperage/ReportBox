package enterprise

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
)

type store interface {
	create(context.Context, Enterprise) (Enterprise, error)
	get(context.Context, uuid.UUID) (Enterprise, error)
	list(context.Context, ListOptions) ([]Enterprise, error)
	update(context.Context, uuid.UUID, Details) (Enterprise, error)
	setActive(context.Context, uuid.UUID, bool) (Enterprise, error)
}

// Service is an internal Go API. Callers must enforce authorization before using it.
type Service struct{ repo store }

func newService(r *repository) *Service { return &Service{repo: r} }

func (s *Service) Create(ctx context.Context, details Details) (Enterprise, error) {
	d, err := normalizeDetails(details)
	if err != nil {
		return Enterprise{}, err
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return Enterprise{}, fmt.Errorf("generate enterprise ID: %w", err)
	}
	now := time.Now().UTC()
	return s.repo.create(ctx, Enterprise{ID: id, Name: d.Name, Description: d.Description, Timezone: d.Timezone, IsActive: true, CreatedAt: now, UpdatedAt: now})
}

func (s *Service) GetByID(ctx context.Context, id uuid.UUID) (Enterprise, error) {
	if id == uuid.Nil {
		return Enterprise{}, fmt.Errorf("%w: enterprise ID is required", ErrInvalidInput)
	}
	return s.repo.get(ctx, id)
}

func (s *Service) List(ctx context.Context, options ListOptions) ([]Enterprise, error) {
	o, err := normalizeList(options)
	if err != nil {
		return nil, err
	}
	return s.repo.list(ctx, o)
}

// Update replaces editable attributes only. It never changes activity or ownership.
func (s *Service) Update(ctx context.Context, id uuid.UUID, details Details) (Enterprise, error) {
	if id == uuid.Nil {
		return Enterprise{}, fmt.Errorf("%w: enterprise ID is required", ErrInvalidInput)
	}
	d, err := normalizeDetails(details)
	if err != nil {
		return Enterprise{}, err
	}
	return s.repo.update(ctx, id, d)
}

func (s *Service) Activate(ctx context.Context, id uuid.UUID) (Enterprise, error) {
	return s.setActive(ctx, id, true)
}
func (s *Service) Deactivate(ctx context.Context, id uuid.UUID) (Enterprise, error) {
	return s.setActive(ctx, id, false)
}

func (s *Service) setActive(ctx context.Context, id uuid.UUID, active bool) (Enterprise, error) {
	if id == uuid.Nil {
		return Enterprise{}, fmt.Errorf("%w: enterprise ID is required", ErrInvalidInput)
	}
	return s.repo.setActive(ctx, id, active)
}
