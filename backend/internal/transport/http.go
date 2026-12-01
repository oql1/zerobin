package transport

import (
	"context"
	"crypto/subtle"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/labstack/echo/v4"

	"zerobin/internal/service"
)

type api struct {
	pastes     *service.Pastes
	cronSecret string
}

func (a api) cleanup(c echo.Context) error {
	r := c.Request()
	if a.cronSecret == "" || subtle.ConstantTimeCompare(
		[]byte(r.Header.Get(echo.HeaderAuthorization)), []byte("Bearer "+a.cronSecret),
	) != 1 {
		return c.String(http.StatusUnauthorized, "unauthorized\n")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	if err := a.pastes.Cleanup(ctx); err != nil {
		return fail(c, err)
	}
	return c.NoContent(http.StatusNoContent)
}

func bearerToken(c echo.Context) string {
	scheme, token, _ := strings.Cut(c.Request().Header.Get(echo.HeaderAuthorization), " ")
	if !strings.EqualFold(scheme, "Bearer") {
		return ""
	}
	return token
}

func fail(c echo.Context, err error) error {
	log.Printf("request failed: %v", err)
	return c.String(http.StatusServiceUnavailable, "service unavailable\n")
}
