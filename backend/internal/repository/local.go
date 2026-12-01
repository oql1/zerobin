package repository

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"time"

	"zerobin/internal/domain"
)

type Local struct {
	dir string
}

func NewLocal(dir string) (Local, error) {
	return Local{dir: dir}, os.MkdirAll(dir, 0700)
}

func (s Local) Create(_ context.Context, share domain.Share) error {
	tmp, err := os.CreateTemp(s.dir, ".pending-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	var expiration int64
	if share.ExpiresAt != nil {
		expiration = share.ExpiresAt.UnixNano()
	}
	if err := binary.Write(tmp, binary.BigEndian, expiration); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := json.NewEncoder(tmp).Encode(share.Envelope()); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Link(tmp.Name(), filepath.Join(s.dir, share.ID))
}

func (s Local) Read(_ context.Context, id string, now time.Time) (domain.Share, error) {
	file, err := os.Open(filepath.Join(s.dir, id))
	if errors.Is(err, os.ErrNotExist) {
		return domain.Share{}, domain.ErrMissing
	}
	if err != nil {
		return domain.Share{}, err
	}
	defer file.Close()
	expires, err := readExpiration(file)
	if err != nil {
		return domain.Share{}, err
	}
	if expires != nil && !expires.After(now) {
		return domain.Share{}, domain.ErrMissing
	}
	// Allow space for the ID and creation timestamp added to a request.
	const limit = domain.MaxRequestBody + 1024
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil {
		return domain.Share{}, err
	}
	if len(data) > limit {
		return domain.Share{}, errors.New("stored envelope exceeds limit")
	}
	var stored domain.ShareEnvelope
	if err := json.Unmarshal(data, &stored); err != nil {
		return domain.Share{}, err
	}
	share, err := stored.ShareInput.Share()
	if err != nil {
		return domain.Share{}, err
	}
	share.ID = id
	share.CreatedAt = stored.CreatedAt
	share.ExpiresAt = expires
	return share, nil
}

func readExpiration(r io.Reader) (*time.Time, error) {
	var unixNano int64
	if err := binary.Read(r, binary.BigEndian, &unixNano); err != nil {
		return nil, err
	}
	if unixNano == 0 {
		return nil, nil
	}
	expires := time.Unix(0, unixNano).UTC()
	return &expires, nil
}

func (s Local) Delete(_ context.Context, id string) error {
	err := os.Remove(filepath.Join(s.dir, id))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (s Local) Cleanup(ctx context.Context, now time.Time) error {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return err
	}
	var cleanupErr error
	for _, entry := range entries {
		if err := ctx.Err(); err != nil {
			return errors.Join(cleanupErr, err)
		}
		if !domain.ValidID(entry.Name()) {
			continue
		}
		path := filepath.Join(s.dir, entry.Name())
		file, err := os.Open(path)
		if err == nil {
			expires, readErr := readExpiration(file)
			_ = file.Close()
			err = readErr
			if err == nil && expires != nil && !expires.After(now) {
				err = s.Delete(ctx, entry.Name())
			}
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			cleanupErr = errors.Join(cleanupErr, err)
		}
	}
	return cleanupErr
}
