package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"time"

	"zerobin/internal/domain"
)

var (
	ErrAttachmentsDisabled = errors.New("attachments are disabled")
)

const downloadTTL = time.Minute

type AttachmentRepository interface {
	ReserveAttachments(context.Context, []domain.Attachment) error
	CreateWithAttachments(context.Context, domain.Share, []string, string) error
	ReadAttachment(context.Context, string, string, time.Time) (domain.Attachment, *time.Time, error)
	OrphanAttachments(context.Context, time.Time) ([]domain.Attachment, error)
	RemoveAttachments(context.Context, []string) error
}

type AttachmentStorage interface {
	Bucket() string
	ValidateBucket(context.Context) error
	SignUpload(context.Context, string) (string, error)
	SignDownload(context.Context, string, time.Duration) (string, error)
	Delete(context.Context, []string) error
}

type Attachments struct {
	repo    AttachmentRepository
	storage AttachmentStorage
}

func NewAttachments(repo AttachmentRepository, storage AttachmentStorage) *Attachments {
	return &Attachments{repo: repo, storage: storage}
}

type Upload struct {
	ID  string `json:"id"`
	URL string `json:"url"`
}

func (a *Attachments) Reserve(ctx context.Context, token string, sizes []int64) ([]Upload, error) {
	if a == nil {
		return nil, ErrAttachmentsDisabled
	}
	owner := accessID(token)
	if owner == "" || len(sizes) == 0 || len(sizes) > domain.MaxAttachments {
		return nil, domain.ErrInvalidAttachments
	}
	var total int64
	for _, size := range sizes {
		if size < 16 || size > domain.MaxAttachmentBytes {
			return nil, domain.ErrInvalidAttachments
		}
		total += size
	}
	if total > domain.MaxAttachmentBytes {
		return nil, domain.ErrInvalidAttachments
	}
	if err := a.storage.ValidateBucket(ctx); err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	reservations := make([]domain.Attachment, 0, len(sizes))
	for _, size := range sizes {
		var randomID [16]byte
		if _, err := rand.Read(randomID[:]); err != nil {
			return nil, err
		}
		reservations = append(reservations, domain.Attachment{
			ID: hex.EncodeToString(randomID[:]), OwnerID: owner, Size: size,
			UploadUntil: now.Add(2 * time.Hour),
			// Supabase grants two hours from signing, which happens after reservation.
			CleanupAfter: now.Add(2*time.Hour + 15*time.Minute),
		})
	}
	if err := a.repo.ReserveAttachments(ctx, reservations); err != nil {
		return nil, err
	}
	uploads := make([]Upload, 0, len(sizes))
	for _, attachment := range reservations {
		url, err := a.storage.SignUpload(ctx, attachment.ObjectKey())
		if err != nil {
			return nil, err
		}
		uploads = append(uploads, Upload{ID: attachment.ID, URL: url})
	}
	return uploads, nil
}

func (a *Attachments) Download(ctx context.Context, pasteID, id, token string) (string, error) {
	if a == nil || !validPasteAccess(pasteID, token) || !domain.ValidID(id) {
		return "", domain.ErrMissing
	}
	now := time.Now()
	attachment, expiresAt, err := a.repo.ReadAttachment(ctx, pasteID, id, now)
	if err != nil {
		return "", err
	}
	ttl := downloadTTL
	if expiresAt != nil {
		ttl = min(ttl, expiresAt.Sub(time.Now()))
		if ttl < time.Second {
			return "", domain.ErrMissing
		}
	}
	return a.storage.SignDownload(ctx, attachment.ObjectKey(), ttl)
}

func (a *Attachments) Cleanup(ctx context.Context, now time.Time) error {
	records, err := a.repo.OrphanAttachments(ctx, now)
	if err != nil {
		return err
	}
	if len(records) == 0 {
		return nil
	}
	ids := make([]string, 0, len(records))
	keys := make([]string, 0, len(records))
	for _, record := range records {
		ids = append(ids, record.ID)
		keys = append(keys, record.ObjectKey())
	}
	if err := a.storage.Delete(ctx, keys); err != nil {
		return err
	}
	return a.repo.RemoveAttachments(ctx, ids)
}
