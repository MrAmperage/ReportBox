package enterprise

import (
	"context"
	"errors"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/platform/database"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type repository struct{ db *gorm.DB }

func newRepository(db *database.Database) *repository { return &repository{db: db.ORM} }

func (r *repository) create(ctx context.Context, e Enterprise) (Enterprise, error) {
	if err := r.db.WithContext(ctx).Create(&e).Error; err != nil {
		return Enterprise{}, err
	}
	return e, nil
}

func (r *repository) get(ctx context.Context, id uuid.UUID) (Enterprise, error) {
	var e Enterprise
	err := r.db.WithContext(ctx).Where("id = ?", id).Take(&e).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return Enterprise{}, ErrNotFound
	}
	if err != nil {
		return Enterprise{}, err
	}
	return e, nil
}

func (r *repository) list(ctx context.Context, o ListOptions) ([]Enterprise, error) {
	items := make([]Enterprise, 0)
	q := r.db.WithContext(ctx).Model(&Enterprise{})
	if o.IsActive != nil {
		q = q.Where("is_active = ?", *o.IsActive)
	}
	if !o.All {
		q = q.Limit(o.Limit).Offset(o.Offset)
	}
	if err := q.Order("created_at ASC, id ASC").Find(&items).Error; err != nil {
		return nil, err
	}
	return items, nil
}

func (r *repository) update(ctx context.Context, id uuid.UUID, d Details) (Enterprise, error) {
	return r.updateFields(ctx, id, map[string]any{"name": d.Name, "description": d.Description, "timezone": d.Timezone})
}

func (r *repository) setActive(ctx context.Context, id uuid.UUID, active bool) (Enterprise, error) {
	return r.updateFields(ctx, id, map[string]any{"is_active": active})
}

// RETURNING gives the resulting row in the same statement, avoiding a read/update race.
// GORM's default scope excludes soft-deleted rows. No save/upsert is used.
func (r *repository) updateFields(ctx context.Context, id uuid.UUID, fields map[string]any) (Enterprise, error) {
	fields["updated_at"] = time.Now().UTC()
	var e Enterprise
	result := r.db.WithContext(ctx).Model(&e).Where("id = ?", id).Clauses(clause.Returning{}).Updates(fields)
	if result.Error != nil {
		return Enterprise{}, result.Error
	}
	if result.RowsAffected == 0 {
		return Enterprise{}, ErrNotFound
	}
	return e, nil
}
