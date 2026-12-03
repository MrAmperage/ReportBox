package authentication

import (
	"context"
	"encoding/binary"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlog "gorm.io/gorm/logger"
)

func TestPostgresSharedAccessTransaction(t *testing.T) {
	dsn := os.Getenv("AUTH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a disposable PostgreSQL database")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: gormlog.Default.LogMode(gormlog.Silent)})
	if err != nil {
		t.Fatal("connect test database failed")
	}
	pool, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pool.SetMaxOpenConns(3)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	id := uuid.New()
	key := int64(binary.BigEndian.Uint64(id[:8]))
	check := func(shared, want bool) error {
		return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			query := "SELECT pg_try_advisory_xact_lock(?)"
			if shared {
				query = "SELECT pg_try_advisory_xact_lock_shared(?)"
			}
			var got bool
			if err := tx.Raw(query, key).Scan(&got).Error; err != nil {
				return err
			}
			if got != want {
				t.Errorf("shared=%t: acquired=%t, want %t", shared, got, want)
			}
			return nil
		})
	}
	if err := accessTransaction(ctx, db, key, true, func(_ *gorm.DB) error {
		if err := check(true, true); err != nil {
			return err
		}
		return check(false, false)
	}); err != nil {
		t.Fatal(err)
	}
	if err := accessTransaction(ctx, db, key, false, func(_ *gorm.DB) error { return check(true, false) }); err != nil {
		t.Fatal(err)
	}
	if err := check(false, true); err != nil {
		t.Fatal(err)
	}
}
