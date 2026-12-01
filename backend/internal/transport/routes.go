package transport

import (
	"net/http"
	"strings"

	"github.com/labstack/echo/v4"

	"zerobin/internal/service"
)

// NewHandler registers the API routes and applies shared HTTP policies.
func NewHandler(pastes *service.Pastes, cronSecret, webOrigin string) *echo.Echo {
	a := api{pastes: pastes, cronSecret: cronSecret}
	e := echo.New()
	e.HideBanner = true
	e.Pre(requestPolicy(webOrigin))
	e.GET("/api/cleanup", a.cleanup)
	e.POST("/api/pastes", a.createPaste)
	e.GET("/api/pastes/attachments", a.attachmentConfig)
	e.POST("/api/pastes/attachments", a.reserveAttachments)
	e.GET("/api/pastes/:id/attachments/:attachment", a.downloadAttachment)
	e.GET("/api/pastes/:id", a.readPaste)
	e.DELETE("/api/pastes/:id", a.deletePaste)
	return e
}

func requestPolicy(webOrigin string) echo.MiddlewareFunc {
	return func(next echo.HandlerFunc) echo.HandlerFunc {
		return func(c echo.Context) error {
			headers := c.Response().Header()
			headers.Set(echo.HeaderCacheControl, "no-store")
			headers.Set(echo.HeaderXContentTypeOptions, "nosniff")

			r := c.Request()
			if r.URL.Path != "/api/pastes" && !strings.HasPrefix(r.URL.Path, "/api/pastes/") {
				return next(c)
			}

			headers.Add(echo.HeaderVary, echo.HeaderOrigin)
			if origin := r.Header.Get(echo.HeaderOrigin); origin != "" {
				allowed := origin == webOrigin
				if webOrigin == "" {
					allowed = origin == "http://localhost:3000" || origin == "http://127.0.0.1:3000"
				}
				if !allowed {
					return c.String(http.StatusForbidden, "origin not allowed\n")
				}
				headers.Set(echo.HeaderAccessControlAllowOrigin, origin)
			}
			if r.Method == http.MethodOptions {
				headers.Set(echo.HeaderAccessControlAllowMethods, "GET, POST, DELETE, OPTIONS")
				headers.Set(echo.HeaderAccessControlAllowHeaders, "Content-Type, Authorization")
				return c.NoContent(http.StatusNoContent)
			}
			return next(c)
		}
	}
}
