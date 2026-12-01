package transport_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"zerobin/internal/domain"
	"zerobin/internal/repository"
	"zerobin/internal/service"
	"zerobin/internal/transport"
)

func TestPasteAPI(t *testing.T) {
	repo, err := repository.NewLocal(filepath.Join(t.TempDir(), "pastes"))
	if err != nil {
		t.Fatal(err)
	}
	const origin = "https://zerobin.example.com"
	token := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{7}, 32))
	handler := transport.NewHandler(service.NewPastes(repo), "cron-secret", origin)
	request := func(method, path, from string, body []byte) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, bytes.NewReader(body))
		req.Header.Set("Origin", from)
		req.Header.Set("Authorization", "Bearer "+token)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if path == "/api/cleanup" {
			req.Header.Set("Authorization", "Bearer cron-secret")
		}
		result := httptest.NewRecorder()
		handler.ServeHTTP(result, req)
		return result
	}

	preflight := request(http.MethodOptions, "/api/pastes", origin, nil)
	if preflight.Code != http.StatusNoContent || preflight.Header().Get("Access-Control-Allow-Origin") != origin ||
		!strings.Contains(preflight.Header().Get("Access-Control-Allow-Methods"), "DELETE") {
		t.Fatalf("unexpected preflight: %d %v", preflight.Code, preflight.Header())
	}
	foreign := request(http.MethodOptions, "/api/pastes", "https://other.example.com", nil)
	if foreign.Code != http.StatusForbidden || foreign.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("unexpected response to a different origin: %d %v", foreign.Code, foreign.Header())
	}

	encode := base64.RawURLEncoding.EncodeToString
	input := domain.ShareInput{
		IV: encode(make([]byte, 12)), Salt: encode(make([]byte, 16)), Ciphertext: encode(make([]byte, 32)),
		HasPassword: true, BurnAfterReading: true,
	}
	body, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	created := request(http.MethodPost, "/api/pastes", origin, body)
	if created.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", created.Code, created.Body)
	}
	var paste domain.ShareEnvelope
	if err := json.Unmarshal(created.Body.Bytes(), &paste); err != nil {
		t.Fatal(err)
	}
	if !domain.ValidID(paste.ID) || paste.CreatedAt.IsZero() || paste.ShareInput != input ||
		!bytes.Contains(created.Body.Bytes(), []byte(`"expiresAt":null`)) {
		t.Fatalf("invalid paste envelope: %s", created.Body)
	}
	path := "/api/pastes/" + paste.ID
	for i := 0; i < 2; i++ {
		read := request(http.MethodGet, path, origin, nil)
		if read.Code != http.StatusOK || read.Body.String() != created.Body.String() ||
			read.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("read: %d %s", read.Code, read.Body)
		}
	}

	expiredToken := bytes.Repeat([]byte{9}, 32)
	expiredHash := sha256.Sum256(expiredToken)
	expiredID := hex.EncodeToString(expiredHash[:16])
	expiredAt := time.Now().Add(-time.Second)
	stored, err := input.Share()
	if err != nil {
		t.Fatal(err)
	}
	stored.ID = expiredID
	stored.CreatedAt = paste.CreatedAt
	stored.ExpiresAt = &expiredAt
	if err := repo.Create(t.Context(), stored); err != nil {
		t.Fatal(err)
	}
	expiredRequest := httptest.NewRequest(http.MethodGet, "/api/pastes/"+expiredID, nil)
	expiredRequest.Header.Set("Authorization", "Bearer "+encode(expiredToken))
	expired := httptest.NewRecorder()
	handler.ServeHTTP(expired, expiredRequest)
	if expired.Code != http.StatusNotFound {
		t.Fatalf("expired paste returned %d", expired.Code)
	}
	if cleanup := request(http.MethodGet, "/api/cleanup", "", nil); cleanup.Code != http.StatusNoContent {
		t.Fatalf("cleanup returned %d", cleanup.Code)
	}
	if _, err := repo.Read(t.Context(), expiredID, time.Time{}); err != domain.ErrMissing {
		t.Fatalf("expected expired paste to be removed, got %v", err)
	}
	if kept := request(http.MethodGet, path, origin, nil); kept.Code != http.StatusOK {
		t.Fatalf("cleanup removed an indefinite paste")
	}

	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		for _, authorization := range []string{"", "Bearer invalid", "Bearer " + encode(expiredToken)} {
			req := httptest.NewRequest(method, path, nil)
			req.Header.Set("Authorization", authorization)
			result := httptest.NewRecorder()
			handler.ServeHTTP(result, req)
			if result.Code != http.StatusNotFound || result.Body.String() != "404 page not found\n" {
				t.Fatalf("%s without valid token returned %d %q", method, result.Code, result.Body)
			}
		}
	}
	if kept := request(http.MethodGet, path, origin, nil); kept.Code != http.StatusOK {
		t.Fatal("unauthorized deletion removed the paste")
	}

	oldID := strings.Repeat("2", 32)
	stored.ID = oldID
	stored.ExpiresAt = nil
	if err := repo.Create(t.Context(), stored); err != nil {
		t.Fatal(err)
	}
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		if legacy := request(method, "/api/pastes/"+oldID, origin, nil); legacy.Code != http.StatusNotFound {
			t.Fatalf("legacy share exposed via %s: %d", method, legacy.Code)
		}
	}
	for i := 0; i < 2; i++ {
		if deleted := request(http.MethodDelete, path, origin, nil); deleted.Code != http.StatusNoContent {
			t.Fatalf("delete returned %d", deleted.Code)
		}
	}
	if missing := request(http.MethodGet, path, origin, nil); missing.Code != http.StatusNotFound {
		t.Fatalf("deleted paste returned %d", missing.Code)
	}
}
