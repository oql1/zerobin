package repository

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"zerobin/internal/domain"
)

type SupabaseStorage struct {
	origin string
	key    string
	bucket string
	client *http.Client
}

func NewSupabaseStorage(origin, key, bucket string) (*SupabaseStorage, error) {
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.User != nil ||
		(parsed.Path != "" && parsed.Path != "/") || parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, fmt.Errorf("SUPABASE_URL must be an HTTPS origin")
	}
	return &SupabaseStorage{
		origin: strings.TrimRight(origin, "/") + "/storage/v1", key: key, bucket: bucket,
		client: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		}},
	}, nil
}

func (s *SupabaseStorage) Bucket() string { return s.bucket }

func (s *SupabaseStorage) ValidateBucket(ctx context.Context) error {
	var bucket struct {
		Public        bool   `json:"public"`
		FileSizeLimit *int64 `json:"file_size_limit"`
	}
	if err := s.request(ctx, http.MethodGet, "/bucket/"+url.PathEscape(s.bucket), nil, &bucket); err != nil {
		return err
	}
	if bucket.Public || bucket.FileSizeLimit == nil || *bucket.FileSizeLimit != domain.MaxAttachmentBytes {
		return fmt.Errorf("Supabase bucket must be private with a 25 MiB per-object limit")
	}
	return nil
}

func (s *SupabaseStorage) SignUpload(ctx context.Context, key string) (string, error) {
	path := "/object/upload/sign/" + url.PathEscape(s.bucket) + "/" + key
	var result struct {
		URL string `json:"url"`
	}
	if err := s.request(ctx, http.MethodPost, path, nil, &result); err != nil {
		return "", err
	}
	return s.signedURL(result.URL, path)
}

func (s *SupabaseStorage) SignDownload(ctx context.Context, key string, ttl time.Duration) (string, error) {
	path := "/object/sign/" + url.PathEscape(s.bucket) + "/" + key
	var result struct {
		URL string `json:"signedURL"`
	}
	if err := s.request(ctx, http.MethodPost, path, map[string]int{"expiresIn": int(ttl / time.Second)}, &result); err != nil {
		return "", err
	}
	return s.signedURL(result.URL, path)
}

func (s *SupabaseStorage) signedURL(raw, path string) (string, error) {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host != "" || parsed.Scheme != "" || parsed.Path != path || parsed.Query().Get("token") == "" {
		return "", fmt.Errorf("Supabase returned an invalid signed URL")
	}
	return s.origin + parsed.String(), nil
}

func (s *SupabaseStorage) Delete(ctx context.Context, keys []string) error {
	return s.request(ctx, http.MethodDelete, "/object/"+url.PathEscape(s.bucket),
		map[string][]string{"prefixes": keys}, nil)
}

func (s *SupabaseStorage) request(ctx context.Context, method, path string, input, output any) error {
	var body []byte
	if input != nil {
		var err error
		body, err = json.Marshal(input)
		if err != nil {
			return err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, s.origin+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("apikey", s.key)
	if !strings.HasPrefix(s.key, "sb_secret_") {
		req.Header.Set("Authorization", "Bearer "+s.key)
	}
	res, err := s.client.Do(req)
	if err != nil {
		return fmt.Errorf("Supabase Storage request failed: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("Supabase Storage returned %d for %s", res.StatusCode, method)
	}
	if output == nil {
		return nil
	}
	return json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(output)
}
