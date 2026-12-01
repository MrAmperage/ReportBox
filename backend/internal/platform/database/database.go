package database

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"time"

	"github.com/MrAmperage/ReportBox/backend/internal/platform/config"
	"go.uber.org/fx"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlog "gorm.io/gorm/logger"
)

// Model is contributed by domain modules using the Fx group db_models.
// Only the owning module registers its models.
type Model struct{ Value any }
type Params struct {
	fx.In
	Lifecycle fx.Lifecycle
	Config    config.Config
	Logger    *slog.Logger
	Models    []Model `group:"db_models"`
}
type Database struct {
	ORM *gorm.DB
	SQL *sql.DB
}

func New(p Params) (*Database, error) {
	// Disable implicit ping; startup uses a bounded context instead.
	db, err := gorm.Open(postgres.Open(p.Config.Database.DSN()), &gorm.Config{DisableAutomaticPing: true, Logger: gormlog.Default.LogMode(gormlog.Silent)})
	if err != nil {
		return nil, fmt.Errorf("initialize PostgreSQL driver: %s", diagnostic(err))
	}
	pool, err := db.DB()
	if err != nil {
		return nil, fmt.Errorf("initialize PostgreSQL pool: %s", diagnostic(err))
	}
	pool.SetMaxOpenConns(20)
	pool.SetMaxIdleConns(10)
	pool.SetConnMaxLifetime(30 * time.Minute)
	pool.SetConnMaxIdleTime(5 * time.Minute)
	p.Lifecycle.Append(fx.Hook{
		OnStart: func(ctx context.Context) error {
			if err := pool.PingContext(ctx); err != nil {
				_ = pool.Close()
				return fmt.Errorf("PostgreSQL connection failed: %s", diagnostic(err))
			}
			models := make([]any, 0, len(p.Models))
			for _, m := range p.Models {
				models = append(models, m.Value)
			}
			if len(models) > 0 {
				if err := db.WithContext(ctx).AutoMigrate(models...); err != nil {
					_ = pool.Close()
					return fmt.Errorf("initialize database schema: %s", diagnostic(err))
				}
			}
			p.Logger.Info("database ready", "models", len(models))
			return nil
		},
		OnStop: func(context.Context) error { return pool.Close() },
	})
	return &Database{ORM: db, SQL: pool}, nil
}
