package domain

import (
	"errors"
	"time"
)

const (
	MaxAttachments     = 3
	MaxAttachmentBytes = 25 * 1024 * 1024
)

type Attachment struct {
	ID           string
	OwnerID      string
	ShareID      *string
	Size         int64
	UploadUntil  time.Time
	CleanupAfter time.Time
}

func (a Attachment) ObjectKey() string {
	return a.OwnerID + "/" + a.ID
}

var (
	ErrInvalidAttachments = errors.New("invalid or incomplete attachments")
	ErrAttachmentCapacity = errors.New("attachment storage capacity reached")
)
