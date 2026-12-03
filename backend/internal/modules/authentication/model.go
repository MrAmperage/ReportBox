package authentication

import (
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/modules/enterprise"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Role struct {
	ID           uuid.UUID              `gorm:"type:uuid;primaryKey" json:"id"`
	EnterpriseID *uuid.UUID             `gorm:"type:uuid;uniqueIndex:auth_role_name,priority:1;index;uniqueIndex:auth_one_admin,where:kind = 'administrator'" json:"enterpriseId"`
	Enterprise   *enterprise.Enterprise `gorm:"foreignKey:EnterpriseID;constraint:OnDelete:RESTRICT" json:"-"`
	Name         string                 `gorm:"type:varchar(100);not null" json:"name"`
	NameKey      string                 `gorm:"type:varchar(100);not null;uniqueIndex:auth_role_name,priority:2" json:"-"`
	Description  string                 `gorm:"type:text;not null" json:"description"`
	Kind         string                 `gorm:"type:varchar(20);not null;check:auth_role_scope,(kind = 'system' AND enterprise_id IS NULL AND is_system) OR (kind = 'administrator' AND enterprise_id IS NOT NULL AND is_system) OR (kind = 'custom' AND enterprise_id IS NOT NULL AND NOT is_system);uniqueIndex:auth_one_system,where:kind = 'system'" json:"kind"`
	IsSystem     bool                   `gorm:"not null" json:"isSystem"`
	CreatedAt    time.Time              `gorm:"type:timestamptz;not null" json:"createdAt"`
	UpdatedAt    time.Time              `gorm:"type:timestamptz;not null" json:"updatedAt"`
}

func (Role) TableName() string { return "auth_roles" }

type Permission struct {
	ID     uuid.UUID `gorm:"type:uuid;primaryKey" json:"id"`
	Code   string    `gorm:"type:varchar(120);uniqueIndex;not null" json:"code"`
	Name   string    `gorm:"type:varchar(200);not null" json:"name"`
	Global bool      `gorm:"not null" json:"global"`
}

func (Permission) TableName() string { return "auth_permissions" }

type RolePermission struct {
	RoleID       uuid.UUID  `gorm:"type:uuid;primaryKey"`
	PermissionID uuid.UUID  `gorm:"type:uuid;primaryKey"`
	Role         Role       `gorm:"foreignKey:RoleID;constraint:OnDelete:CASCADE"`
	Permission   Permission `gorm:"foreignKey:PermissionID;constraint:OnDelete:RESTRICT"`
}

func (RolePermission) TableName() string { return "auth_role_permissions" }

type User struct {
	ID                   uuid.UUID              `gorm:"type:uuid;primaryKey" json:"id"`
	EnterpriseID         *uuid.UUID             `gorm:"type:uuid;index" json:"enterpriseId"`
	Enterprise           *enterprise.Enterprise `gorm:"foreignKey:EnterpriseID;constraint:OnDelete:RESTRICT" json:"-"`
	SelectedEnterpriseID *uuid.UUID             `gorm:"type:uuid;index" json:"-"`
	RoleID               uuid.UUID              `gorm:"type:uuid;not null;index" json:"roleId"`
	Role                 Role                   `gorm:"foreignKey:RoleID;constraint:OnDelete:RESTRICT" json:"-"`
	Login                string                 `gorm:"type:varchar(100);uniqueIndex;not null" json:"login"`
	PasswordHash         string                 `gorm:"type:text;not null" json:"-"`
	FirstName            string                 `gorm:"type:varchar(100);not null" json:"firstName"`
	LastName             string                 `gorm:"type:varchar(100);not null" json:"lastName"`
	MiddleName           string                 `gorm:"type:varchar(100);not null" json:"middleName"`
	IsActive             bool                   `gorm:"not null" json:"isActive"`
	CreatedAt            time.Time              `gorm:"type:timestamptz;not null" json:"createdAt"`
	UpdatedAt            time.Time              `gorm:"type:timestamptz;not null" json:"updatedAt"`
	DeletedAt            gorm.DeletedAt         `gorm:"type:timestamptz;index" json:"-"`
}

func (User) TableName() string { return "auth_users" }

type Session struct {
	ID                 uuid.UUID  `gorm:"type:uuid;primaryKey" json:"id"`
	UserID             uuid.UUID  `gorm:"type:uuid;not null;index" json:"userId"`
	User               User       `gorm:"foreignKey:UserID;constraint:OnDelete:RESTRICT" json:"-"`
	ActiveEnterpriseID *uuid.UUID `gorm:"type:uuid;index" json:"-"`
	TokenHash          string     `gorm:"type:char(64);uniqueIndex;not null" json:"-"`
	IPAddress          string     `gorm:"type:varchar(128);not null" json:"ipAddress"`
	UserAgent          string     `gorm:"type:varchar(512);not null" json:"userAgent"`
	CreatedAt          time.Time  `gorm:"type:timestamptz;not null" json:"createdAt"`
	LastActivityAt     time.Time  `gorm:"type:timestamptz;not null" json:"lastActivityAt"`
	ExpiresAt          time.Time  `gorm:"type:timestamptz;not null;index" json:"expiresAt"`
	RevokedAt          *time.Time `gorm:"type:timestamptz;index" json:"revokedAt"`
}

func (Session) TableName() string { return "auth_sessions" }
