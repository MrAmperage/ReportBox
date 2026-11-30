package enterprise

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Enterprise is the root of a tenant's business data. It has no parent enterprise.
type Enterprise struct {
	ID          uuid.UUID      `gorm:"type:uuid;primaryKey"`
	Name        string         `gorm:"type:varchar(200);not null"`
	Description string         `gorm:"type:text;not null"`
	Timezone    string         `gorm:"type:varchar(128);not null"`
	IsActive    bool           `gorm:"not null"`
	CreatedAt   time.Time      `gorm:"type:timestamptz;not null"`
	UpdatedAt   time.Time      `gorm:"type:timestamptz;not null"`
	DeletedAt   gorm.DeletedAt `gorm:"type:timestamptz;index"`
}

func (Enterprise) TableName() string { return "enterprises" }
