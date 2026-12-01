package repository

import (
	"bytes"
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestLocalReadsExistingPaste(t *testing.T) {
	dir := t.TempDir()
	repo, err := NewLocal(dir)
	if err != nil {
		t.Fatal(err)
	}
	const id = "1234567890abcdef1234567890abcdef"
	expiration := time.Date(2030, 1, 2, 3, 4, 5, 0, time.UTC)
	record := binary.BigEndian.AppendUint64(nil, uint64(expiration.UnixNano()))
	record = append(record, `{"iv":"AAECAwQFBgcICQoL","ciphertext":"_wABAgMEBQYHCAkKCwwNDg","hasPassword":false,"expiresAt":"2030-01-02T03:04:05Z","burnAfterReading":true,"id":"1234567890abcdef1234567890abcdef","createdAt":"2030-01-02T01:00:00Z"}`...)
	if err := os.WriteFile(filepath.Join(dir, id), record, 0600); err != nil {
		t.Fatal(err)
	}

	share, err := repo.Read(t.Context(), id, expiration.Add(-time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	createdAt := time.Date(2030, 1, 2, 1, 0, 0, 0, time.UTC)
	if share.ID != id || !share.CreatedAt.Equal(createdAt) ||
		share.ExpiresAt == nil || !share.ExpiresAt.Equal(expiration) ||
		share.HasPassword || share.Salt != nil || !share.BurnAfterReading ||
		!bytes.Equal(share.IV, []byte{0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11}) ||
		!bytes.Equal(share.Ciphertext, []byte{255, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14}) {
		t.Fatalf("could not recover the existing paste: %+v", share)
	}
}
