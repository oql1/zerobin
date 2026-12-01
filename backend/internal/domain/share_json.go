package domain

import (
	"encoding/base64"
	"errors"
	"time"
)

const MaxRequestBody = 4_400_000

// ShareInput is the JSON body accepted when creating a paste.
type ShareInput struct {
	IV               string     `json:"iv"`
	Ciphertext       string     `json:"ciphertext"`
	Salt             string     `json:"salt,omitempty"`
	HasPassword      bool       `json:"hasPassword"`
	ExpiresAt        *time.Time `json:"expiresAt"`
	BurnAfterReading bool       `json:"burnAfterReading"`
}

// ShareEnvelope is the JSON representation used by the API and local storage.
type ShareEnvelope struct {
	ShareInput
	ID        string    `json:"id"`
	CreatedAt time.Time `json:"createdAt"`
}

func (in ShareInput) Share() (Share, error) {
	encoding := base64.RawURLEncoding.Strict()
	iv, err := encoding.DecodeString(in.IV)
	if err != nil || len(in.IV) != encoding.EncodedLen(len(iv)) {
		return Share{}, errors.New("invalid IV encoding")
	}
	var salt []byte
	if in.Salt != "" {
		salt, err = encoding.DecodeString(in.Salt)
		if err != nil || len(in.Salt) != encoding.EncodedLen(len(salt)) {
			return Share{}, errors.New("invalid salt encoding")
		}
	}
	ciphertext, err := encoding.DecodeString(in.Ciphertext)
	if err != nil {
		return Share{}, errors.New("invalid ciphertext encoding")
	}
	return Share{
		IV:               iv,
		Salt:             salt,
		Ciphertext:       ciphertext,
		HasPassword:      in.HasPassword,
		ExpiresAt:        in.ExpiresAt,
		BurnAfterReading: in.BurnAfterReading,
	}, nil
}

func (share Share) Envelope() ShareEnvelope {
	encoding := base64.RawURLEncoding
	return ShareEnvelope{
		ShareInput: ShareInput{
			IV:               encoding.EncodeToString(share.IV),
			Ciphertext:       encoding.EncodeToString(share.Ciphertext),
			Salt:             encoding.EncodeToString(share.Salt),
			HasPassword:      share.HasPassword,
			ExpiresAt:        share.ExpiresAt,
			BurnAfterReading: share.BurnAfterReading,
		},
		ID:        share.ID,
		CreatedAt: share.CreatedAt,
	}
}
