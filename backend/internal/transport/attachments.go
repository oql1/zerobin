package transport

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/labstack/echo/v4"

	"zerobin/internal/domain"
	"zerobin/internal/service"
)

func (a api) attachmentConfig(c echo.Context) error {
	return c.JSON(http.StatusOK, map[string]bool{"enabled": a.pastes.Attachments() != nil})
}

func (a api) reserveAttachments(c echo.Context) error {
	r := c.Request()
	decoder := json.NewDecoder(http.MaxBytesReader(c.Response(), r.Body, 1024))
	decoder.DisallowUnknownFields()
	var input struct {
		Sizes []int64 `json:"sizes"`
	}
	if err := decoder.Decode(&input); err != nil {
		return invalidPaste(c, err)
	}
	if err := decoder.Decode(new(json.RawMessage)); err != io.EOF {
		return invalidPaste(c, err)
	}
	uploads, err := a.pastes.Attachments().Reserve(r.Context(), bearerToken(c), input.Sizes)
	if err != nil {
		return attachmentError(c, err)
	}
	return c.JSON(http.StatusCreated, uploads)
}

func (a api) downloadAttachment(c echo.Context) error {
	url, err := a.pastes.Attachments().Download(c.Request().Context(), c.Param("id"), c.Param("attachment"), bearerToken(c))
	if err != nil {
		return attachmentError(c, err)
	}
	return c.JSON(http.StatusOK, map[string]string{"url": url})
}

func attachmentError(c echo.Context, err error) error {
	switch {
	case errors.Is(err, domain.ErrMissing):
		return c.String(http.StatusNotFound, "404 page not found\n")
	case errors.Is(err, domain.ErrInvalidAttachments):
		return c.String(http.StatusBadRequest, "invalid or incomplete attachments\n")
	case errors.Is(err, domain.ErrAttachmentCapacity):
		return c.String(http.StatusTooManyRequests, "attachment storage capacity reached\n")
	case errors.Is(err, service.ErrAttachmentsDisabled):
		return c.String(http.StatusServiceUnavailable, "attachments are disabled\n")
	default:
		return fail(c, err)
	}
}
