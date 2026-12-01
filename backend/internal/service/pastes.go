package service

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"math"
	"time"

	"zerobin/internal/domain"
)

var ErrInvalidPaste = errors.New("invalid encrypted paste")

type Repository interface {
	Create(context.Context, domain.Share) error
	Read(context.Context, string, time.Time) (domain.Share, error)
	Delete(context.Context, string) error
	Cleanup(context.Context, time.Time) error
}

type Pastes struct {
	repository  Repository
	attachments *Attachments
}

func NewPastes(repository Repository) *Pastes {
	return &Pastes{repository: repository}
}

func (p *Pastes) EnableAttachments(attachments *Attachments) {
	p.attachments = attachments
}

func (p *Pastes) Attachments() *Attachments {
	return p.attachments
}

func (p *Pastes) Create(ctx context.Context, share domain.Share, token string, attachmentIDs ...string) (domain.Share, error) {
	id := accessID(token)
	if id == "" || len(share.IV) != 12 || len(share.Ciphertext) < 16 ||
		(share.HasPassword && len(share.Salt) != 16) ||
		(!share.HasPassword && len(share.Salt) != 0) {
		return domain.Share{}, ErrInvalidPaste
	}

	now := time.Now().UTC()
	if share.ExpiresAt != nil {
		expires := share.ExpiresAt.UTC()
		if !expires.After(now) || expires.After(time.Unix(0, math.MaxInt64)) {
			return domain.Share{}, ErrInvalidPaste
		}
		share.ExpiresAt = &expires
	}

	share.ID = id
	share.CreatedAt = now
	if len(attachmentIDs) > 0 {
		if p.attachments == nil {
			return domain.Share{}, ErrAttachmentsDisabled
		}
		if len(attachmentIDs) > domain.MaxAttachments {
			return domain.Share{}, domain.ErrInvalidAttachments
		}
		for _, id := range attachmentIDs {
			if !domain.ValidID(id) {
				return domain.Share{}, domain.ErrInvalidAttachments
			}
		}
		if err := p.attachments.repo.CreateWithAttachments(ctx, share, attachmentIDs, p.attachments.storage.Bucket()); err != nil {
			return domain.Share{}, err
		}
	} else if err := p.repository.Create(ctx, share); err != nil {
		return domain.Share{}, err
	}
	return share, nil
}

func (p *Pastes) Read(ctx context.Context, id, token string) (domain.Share, error) {
	if !validPasteAccess(id, token) {
		return domain.Share{}, domain.ErrMissing
	}
	share, err := p.repository.Read(ctx, id, time.Now())
	if err != nil {
		return domain.Share{}, err
	}
	if share.Expired(time.Now()) {
		return domain.Share{}, domain.ErrMissing
	}
	return share, nil
}

func (p *Pastes) Delete(ctx context.Context, id, token string) error {
	if !validPasteAccess(id, token) {
		return domain.ErrMissing
	}
	return p.repository.Delete(ctx, id)
}

func (p *Pastes) Cleanup(ctx context.Context) error {
	now := time.Now()
	err := p.repository.Cleanup(ctx, now)
	if p.attachments != nil {
		err = errors.Join(err, p.attachments.Cleanup(ctx, now))
	}
	return err
}

func validPasteAccess(id, token string) bool {
	if !domain.ValidID(id) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(id), []byte(accessID(token))) == 1
}

// The ID is derived from the access token, allowing authorization before a repository read.
func accessID(token string) string {
	const tokenBytes = 32
	if len(token) != base64.RawURLEncoding.EncodedLen(tokenBytes) {
		return ""
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(raw) != tokenBytes {
		return ""
	}
	digest := sha256.Sum256(raw)
	return hex.EncodeToString(digest[:16])
}
