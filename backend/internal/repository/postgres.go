package repository

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"zerobin/internal/domain"
)

type shareRecord domain.Share

func (shareRecord) TableName() string { return "public.shares" }

type Postgres struct {
	db    *gorm.DB
	sqlDB *sql.DB
}

func NewPostgres(ctx context.Context, databaseURL string) (*Postgres, error) {
	db, err := gorm.Open(postgres.New(postgres.Config{DSN: databaseURL, PreferSimpleProtocol: true}), &gorm.Config{DisableAutomaticPing: true, Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		return nil, err
	}
	sqlDB, err := db.DB()
	if err != nil {
		return nil, err
	}
	if err := sqlDB.PingContext(ctx); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	return &Postgres{db: db, sqlDB: sqlDB}, nil
}

func (s *Postgres) Close() { _ = s.sqlDB.Close() }

func (s *Postgres) Create(ctx context.Context, share domain.Share) error {
	record := shareRecord(share)
	return s.db.WithContext(ctx).Create(&record).Error
}

func (s *Postgres) Read(ctx context.Context, id string, now time.Time) (domain.Share, error) {
	var record shareRecord
	err := s.db.WithContext(ctx).Where("id = ? AND (expires_at IS NULL OR expires_at > ?)", id, now).Take(&record).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.Share{}, domain.ErrMissing
	}
	if err != nil {
		return domain.Share{}, err
	}
	return domain.Share(record), nil
}

func (s *Postgres) Delete(ctx context.Context, id string) error {
	return s.db.WithContext(ctx).Where("id = ?", id).Delete(&shareRecord{}).Error
}

func (s *Postgres) Cleanup(ctx context.Context, now time.Time) error {
	return s.db.WithContext(ctx).Where("expires_at <= ?", now).Delete(&shareRecord{}).Error
}
