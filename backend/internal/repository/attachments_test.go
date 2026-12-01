package repository

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"os"
	"testing"
	"time"

	"zerobin/internal/domain"
	"zerobin/internal/service"
)

type testStorage struct {
	uploads    []string
	downloads  []string
	deleted    []string
	failDelete bool
}

func (s *testStorage) Bucket() string                         { return "zerobin-attachments" }
func (s *testStorage) ValidateBucket(_ context.Context) error { return nil }
func (s *testStorage) SignUpload(_ context.Context, key string) (string, error) {
	s.uploads = append(s.uploads, key)
	return "https://storage.example/upload", nil
}
func (s *testStorage) SignDownload(_ context.Context, key string, _ time.Duration) (string, error) {
	s.downloads = append(s.downloads, key)
	return "https://storage.example/download", nil
}
func (s *testStorage) Delete(_ context.Context, keys []string) error {
	if s.failDelete {
		return errors.New("Storage unavailable")
	}
	s.deleted = append(s.deleted, keys...)
	return nil
}

func TestDirectAttachments(t *testing.T) {
	dsn := os.Getenv("ZEROBIN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ZEROBIN_TEST_DATABASE_URL is not set")
	}
	ctx := t.Context()
	repo, err := NewPostgres(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(repo.Close)

	// The isolated test database simulates the metadata published by Supabase Storage.
	if err := repo.db.Exec(`
		DO $$ BEGIN
			IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
			IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
		END $$;
		CREATE SCHEMA IF NOT EXISTS storage;
		CREATE TABLE IF NOT EXISTS storage.objects (bucket_id text, name text PRIMARY KEY, metadata jsonb);
	`).Error; err != nil {
		t.Fatal(err)
	}
	schema, err := os.ReadFile("../../schema.sql")
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.db.Exec(string(schema)).Error; err != nil {
		t.Fatal(err)
	}

	storage := &testStorage{}
	attachments := service.NewAttachments(repo, storage)
	pastes := service.NewPastes(repo)
	pastes.EnableAttachments(attachments)
	token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{17}, 32))
	upload, err := attachments.Reserve(ctx, token, []int64{128, 64})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		repo.db.Exec("DELETE FROM public.attachments WHERE id IN ?", []string{upload[0].ID, upload[1].ID})
		repo.db.Exec("DELETE FROM storage.objects WHERE name IN ?", storage.uploads)
	})
	share := domain.Share{IV: make([]byte, 12), Ciphertext: make([]byte, 16)}
	if _, err := pastes.Create(ctx, share, token, upload[0].ID); !errors.Is(err, domain.ErrInvalidAttachments) {
		t.Fatalf("an upload without an object was accepted: %v", err)
	}
	if err := repo.db.Exec("INSERT INTO storage.objects VALUES (?, ?, ?::jsonb)",
		storage.Bucket(), storage.uploads[0], `{"size":127}`).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := pastes.Create(ctx, share, token, upload[0].ID); !errors.Is(err, domain.ErrInvalidAttachments) {
		t.Fatalf("an upload with the wrong size was accepted: %v", err)
	}
	if err := repo.db.Exec("UPDATE storage.objects SET metadata = ?::jsonb WHERE name = ?",
		`{"size":128}`, storage.uploads[0]).Error; err != nil {
		t.Fatal(err)
	}
	created, err := pastes.Create(ctx, share, token, upload[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { repo.Delete(context.Background(), created.ID) })
	if _, err := attachments.Download(ctx, created.ID, upload[0].ID, ""); !errors.Is(err, domain.ErrMissing) {
		t.Fatalf("unsigned download: %v", err)
	}
	if _, err := attachments.Download(ctx, created.ID, upload[1].ID, token); !errors.Is(err, domain.ErrMissing) {
		t.Fatalf("download of an unconfirmed attachment: %v", err)
	}
	if _, err := attachments.Download(ctx, created.ID, upload[0].ID, token); err != nil || len(storage.downloads) != 1 || storage.downloads[0] != storage.uploads[0] {
		t.Fatalf("confirmed attachment was not signed: %v", err)
	}

	later := time.Now().Add(3 * time.Hour)
	if err := attachments.Cleanup(ctx, time.Now()); err != nil || len(storage.deleted) != 0 {
		t.Fatalf("cleanup touched an active upload: %v", err)
	}
	storage.failDelete = true
	if err := attachments.Cleanup(ctx, later); err == nil {
		t.Fatal("cleanup did not report the Storage error")
	}
	storage.failDelete = false
	if err := attachments.Cleanup(ctx, later); err != nil || len(storage.deleted) != 1 || storage.deleted[0] != storage.uploads[1] {
		t.Fatalf("cleanup failed to retry the orphan: %v", err)
	}
	if err := pastes.Delete(ctx, created.ID, token); err != nil {
		t.Fatal(err)
	}
	if _, err := attachments.Download(ctx, created.ID, upload[0].ID, token); !errors.Is(err, domain.ErrMissing) {
		t.Fatalf("download after deleting the paste: %v", err)
	}
	if err := attachments.Cleanup(ctx, later); err != nil || len(storage.deleted) != 2 || storage.deleted[1] != storage.uploads[0] {
		t.Fatalf("cleanup did not remove the deleted paste's attachment: %v", err)
	}
}
