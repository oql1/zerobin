package repository

import (
	"bytes"
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"zerobin/internal/domain"
)

func TestPostgresIntegration(t *testing.T) {
	databaseURL := os.Getenv("ZEROBIN_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("ZEROBIN_TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	repo, err := NewPostgres(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(repo.Close)
	if err := repo.db.Exec(`CREATE TABLE IF NOT EXISTS public.shares (
		id text primary key, expires_at timestamptz, ciphertext bytea not null, iv bytea not null, salt bytea, has_password boolean not null, burn_after_reading boolean not null, created_at timestamptz not null
	)`).Error; err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC().Truncate(time.Microsecond)
	permanent := domain.Share{
		ID:               "11111111111111111111111111111111",
		CreatedAt:        now,
		HasPassword:      true,
		BurnAfterReading: true,
		IV:               bytes.Repeat([]byte{0x01}, 12),
		Salt:             bytes.Repeat([]byte{0x02}, 16),
		Ciphertext:       []byte{0x00, 0xff, 0x5c, 0x01},
	}
	expiredAt := now.Add(-time.Minute)
	expired := domain.Share{
		ID:         "22222222222222222222222222222222",
		CreatedAt:  now.Add(-time.Hour),
		ExpiresAt:  &expiredAt,
		IV:         permanent.IV,
		Ciphertext: permanent.Ciphertext,
	}
	t.Cleanup(func() {
		repo.db.Where("id IN ?", []string{permanent.ID, expired.ID}).Delete(&shareRecord{})
	})
	for _, item := range []domain.Share{permanent, expired} {
		if err := repo.Create(ctx, item); err != nil {
			t.Fatal(err)
		}
	}
	item, err := repo.Read(ctx, permanent.ID, now)
	if err != nil {
		t.Fatal(err)
	}
	if item.ID != permanent.ID || item.ExpiresAt != nil || !item.CreatedAt.Equal(permanent.CreatedAt) ||
		!bytes.Equal(item.Ciphertext, permanent.Ciphertext) || !bytes.Equal(item.IV, permanent.IV) ||
		!bytes.Equal(item.Salt, permanent.Salt) || !item.HasPassword || !item.BurnAfterReading {
		t.Fatalf("read permanent: %+v", item)
	}
	item, err = repo.Read(ctx, expired.ID, expiredAt.Add(-time.Second))
	if err != nil {
		t.Fatal(err)
	}
	if item.ExpiresAt == nil || !item.ExpiresAt.Equal(expiredAt) || item.Salt != nil || item.HasPassword || item.BurnAfterReading {
		t.Fatalf("read before expiration: %+v", item)
	}
	if _, err := repo.Read(ctx, expired.ID, now); !errors.Is(err, domain.ErrMissing) {
		t.Fatalf("read expired: %v", err)
	}
	if err := repo.Cleanup(ctx, now); err != nil {
		t.Fatal(err)
	}
	var remaining int64
	if err := repo.db.Model(&shareRecord{}).Where("id = ?", expired.ID).Count(&remaining).Error; err != nil || remaining != 0 {
		t.Fatalf("cleanup left %d expired records: %v", remaining, err)
	}
	if err := repo.Delete(ctx, permanent.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Read(ctx, permanent.ID, now); !errors.Is(err, domain.ErrMissing) {
		t.Fatalf("read deleted: %v", err)
	}
}
