package domain

import (
	"errors"
	"regexp"
	"time"
)

var (
	ErrMissing = errors.New("share not found")
	shareID    = regexp.MustCompile("^[a-f0-9]{32}$")
)

// Share is an encrypted paste with its metadata. A nil expiration means it never expires.
type Share struct {
	ID               string
	CreatedAt        time.Time
	ExpiresAt        *time.Time
	HasPassword      bool
	BurnAfterReading bool
	IV               []byte
	Salt             []byte
	Ciphertext       []byte
}

func (s Share) Expired(now time.Time) bool {
	return s.ExpiresAt != nil && !s.ExpiresAt.After(now)
}

func ValidID(id string) bool {
	return shareID.MatchString(id)
}
