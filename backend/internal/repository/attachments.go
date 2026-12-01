package repository

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"

	"zerobin/internal/domain"
)

type attachmentRecord domain.Attachment

func (attachmentRecord) TableName() string { return "public.attachments" }

// Cap the number of reserved objects at 32, even if clients misreport their size.
// The dedicated bucket enforces the 25 MiB per-object cap.
const maxStoredAttachments = 32

func (s *Postgres) ReserveAttachments(ctx context.Context, uploads []domain.Attachment) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT pg_advisory_xact_lock(17463920)").Error; err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&attachmentRecord{}).Count(&count).Error; err != nil {
			return err
		}
		if count+int64(len(uploads)) > maxStoredAttachments {
			return domain.ErrAttachmentCapacity
		}
		records := make([]attachmentRecord, 0, len(uploads))
		for _, upload := range uploads {
			records = append(records, attachmentRecord(upload))
		}
		return tx.Create(&records).Error
	})
}

func (s *Postgres) CreateWithAttachments(ctx context.Context, share domain.Share, ids []string, bucket string) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		record := shareRecord(share)
		if err := tx.Create(&record).Error; err != nil {
			return err
		}

		// Read Storage metadata to confirm the exact ciphertext size. Storage owns its tables.
		result := tx.Exec(`
			UPDATE public.attachments AS a
			SET share_id = ?
			FROM storage.objects AS o
			WHERE a.id IN ? AND a.owner_id = ? AND a.share_id IS NULL
				AND a.upload_until > now()
				AND o.bucket_id = ? AND o.name = a.owner_id || '/' || a.id
				AND (o.metadata->>'size')::bigint = a.size
				AND (
					SELECT sum(size) FROM public.attachments
					WHERE id IN ? AND owner_id = ?
				) <= ?
		`, share.ID, ids, share.ID, bucket, ids, share.ID, domain.MaxAttachmentBytes)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != int64(len(ids)) {
			return domain.ErrInvalidAttachments
		}
		return nil
	})
}

func (s *Postgres) ReadAttachment(ctx context.Context, pasteID, id string, now time.Time) (domain.Attachment, *time.Time, error) {
	var result struct {
		Attachment attachmentRecord `gorm:"embedded"`
		ExpiresAt  *time.Time
	}
	err := s.db.WithContext(ctx).Table("public.attachments AS a").
		Select("a.*, s.expires_at").
		Joins("JOIN public.shares s ON s.id = a.share_id").
		Where("a.id = ? AND s.id = ? AND (s.expires_at IS NULL OR s.expires_at > ?)", id, pasteID, now).
		Take(&result).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.Attachment{}, nil, domain.ErrMissing
	}
	return domain.Attachment(result.Attachment), result.ExpiresAt, err
}

func (s *Postgres) OrphanAttachments(ctx context.Context, now time.Time) ([]domain.Attachment, error) {
	var records []attachmentRecord
	if err := s.db.WithContext(ctx).Where("share_id IS NULL AND cleanup_after <= ?", now).
		Order("cleanup_after").Limit(32).Find(&records).Error; err != nil {
		return nil, err
	}
	uploads := make([]domain.Attachment, 0, len(records))
	for _, record := range records {
		uploads = append(uploads, domain.Attachment(record))
	}
	return uploads, nil
}

func (s *Postgres) RemoveAttachments(ctx context.Context, ids []string) error {
	return s.db.WithContext(ctx).Where("id IN ? AND share_id IS NULL", ids).Delete(&attachmentRecord{}).Error
}
