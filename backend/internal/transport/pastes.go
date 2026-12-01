package transport

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/labstack/echo/v4"

	"zerobin/internal/domain"
	"zerobin/internal/service"
)

func (a api) createPaste(c echo.Context) error {
	r := c.Request()
	contentType, _, err := mime.ParseMediaType(r.Header.Get(echo.HeaderContentType))
	if err != nil || contentType != echo.MIMEApplicationJSON {
		return c.String(http.StatusUnsupportedMediaType, "expected an encrypted JSON envelope\n")
	}
	decoder := json.NewDecoder(http.MaxBytesReader(c.Response(), r.Body, domain.MaxRequestBody))
	decoder.DisallowUnknownFields()
	var input struct {
		domain.ShareInput
		AttachmentIDs []string `json:"attachmentIds"`
	}
	if err := decoder.Decode(&input); err != nil {
		return invalidPaste(c, err)
	}
	if err := decoder.Decode(new(json.RawMessage)); err != io.EOF {
		return invalidPaste(c, err)
	}
	share, err := input.Share()
	if err != nil {
		return invalidPaste(c, err)
	}
	share, err = a.pastes.Create(r.Context(), share, bearerToken(c), input.AttachmentIDs...)
	if errors.Is(err, domain.ErrInvalidAttachments) || errors.Is(err, service.ErrAttachmentsDisabled) {
		return attachmentError(c, err)
	}
	if errors.Is(err, service.ErrInvalidPaste) {
		return invalidPaste(c, err)
	}
	if err != nil {
		return fail(c, err)
	}
	return c.JSON(http.StatusCreated, share.Envelope())
}

func (a api) readPaste(c echo.Context) error {
	share, err := a.pastes.Read(c.Request().Context(), c.Param("id"), bearerToken(c))
	if errors.Is(err, domain.ErrMissing) {
		return c.String(http.StatusNotFound, "404 page not found\n")
	}
	if err != nil {
		return fail(c, err)
	}
	return c.JSON(http.StatusOK, share.Envelope())
}

func (a api) deletePaste(c echo.Context) error {
	err := a.pastes.Delete(c.Request().Context(), c.Param("id"), bearerToken(c))
	if errors.Is(err, domain.ErrMissing) {
		return c.String(http.StatusNotFound, "404 page not found\n")
	}
	if err != nil {
		return fail(c, err)
	}
	return c.NoContent(http.StatusNoContent)
}

func invalidPaste(c echo.Context, err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return c.String(http.StatusRequestEntityTooLarge, "encrypted envelope too large\n")
	}
	return c.String(http.StatusBadRequest, "invalid encrypted envelope\n")
}
