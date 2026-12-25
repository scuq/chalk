package auth

// 162-1: HTTP routes to report a message (docs/phases/PHASE-162-REPORT.md).
//
//	POST /api/reports                     a member reports a message
//	GET  /api/admin/reports               the administrator lists reports
//	POST /api/admin/reports/{id}/resolve  the administrator resolves a report

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/store"
)

const (
	// A user can file reportRateLimit reports in each reportRateWindow.
	reportRateLimit  = 20
	reportRateWindow = time.Hour

	// Length limits in characters. The check constraints of migration 0070
	// hold the same values.
	reportNoteMax       = 1000
	reportExcerptMax    = 4000
	reportResolutionMax = 1000
)

// A createReportRequest is the body of POST /api/reports. MessageTS is the
// timestamp of the message in Unix milliseconds. Excerpt is the text that the
// reporter chose to share, and it is empty if the reporter shared nothing.
type createReportRequest struct {
	ChannelID string `json:"channel_id"`
	MessageID string `json:"message_id"`
	MessageTS int64  `json:"message_ts"`
	Reason    string `json:"reason"`
	Note      string `json:"note"`
	Excerpt   string `json:"excerpt"`
}

// A createReportResponse is the body of the 201 answer of POST /api/reports.
type createReportResponse struct {
	ID string `json:"id"`
}

// handleCreateReport files a report for one message.
//
// The server finds the sender of the message, and the request cannot name
// another user. A guest gets 403. A message that does not exist and a channel
// that the caller is not in give the same 404, so a non-member learns nothing
// about the channel. The log line message_reported records whether the
// reporter shared text, and never records the text.
func (d *HTTPDeps) handleCreateReport(w http.ResponseWriter, r *http.Request, su *SessionUser) {
	if su.IsGuest {
		writeError(w, http.StatusForbidden, "guest_forbidden", "a guest cannot report a message")
		return
	}
	var req createReportRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", err.Error())
		return
	}
	channelID, cerr := uuid.Parse(req.ChannelID)
	messageID, merr := uuid.Parse(req.MessageID)
	if cerr != nil || merr != nil || req.MessageTS <= 0 {
		writeError(w, http.StatusBadRequest, "bad_message", "channel_id, message_id and message_ts are required")
		return
	}
	if !store.ReportReasons[req.Reason] {
		writeError(w, http.StatusBadRequest, "bad_reason", "reason must be spam, harassment, illegal or other")
		return
	}
	note := strings.TrimSpace(req.Note)
	excerpt := strings.TrimSpace(req.Excerpt)
	if utf8.RuneCountInString(note) > reportNoteMax || utf8.RuneCountInString(excerpt) > reportExcerptMax {
		writeError(w, http.StatusBadRequest, "too_long", "the note or the shared text is too long")
		return
	}
	if d.reportLimiter != nil && !d.reportLimiter.Allow(su.UserID.String()) {
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many reports; try again later")
		return
	}

	id, err := d.Store.CreateReport(r.Context(), store.CreateReportInput{
		ReporterID: su.UserID,
		ChannelID:  channelID,
		MessageID:  messageID,
		MessageTS:  time.UnixMilli(req.MessageTS).UTC(),
		Reason:     req.Reason,
		Note:       note,
		Excerpt:    excerpt,
	})
	switch {
	case err == nil:
	case errors.Is(err, store.ErrMessageNotFound), errors.Is(err, store.ErrNotAMember):
		writeError(w, http.StatusNotFound, "message_not_found", "no such message in a channel you are in")
		return
	case errors.Is(err, store.ErrReportOwn):
		writeError(w, http.StatusConflict, "own_message", "you cannot report your own message")
		return
	case errors.Is(err, store.ErrAlreadyReported):
		writeError(w, http.StatusConflict, "already_reported", "you already reported this message")
		return
	default:
		d.Logger.Printf("reports/create: %v", err)
		writeError(w, http.StatusInternalServerError, "report_failed", "could not file the report")
		return
	}
	d.secLog("message_reported report=%s reporter=%s channel=%s reason=%s shared_text=%t",
		id, su.UserID, channelID, req.Reason, excerpt != "")
	writeJSON(w, http.StatusCreated, createReportResponse{ID: id.String()})
}

// A listReportsResponse is the body of GET /api/admin/reports. Limit and
// Offset are the values that the server applied.
type listReportsResponse struct {
	Reports []store.Report `json:"reports"`
	Total   int            `json:"total"`
	Limit   int            `json:"limit"`
	Offset  int            `json:"offset"`
}

// handleAdminListReports lists reports for the administrator. The query
// values are status (open, resolved, or all), limit, and offset.
func (d *HTTPDeps) handleAdminListReports(w http.ResponseWriter, r *http.Request) {
	RequireAdmin(d.Store, func(w http.ResponseWriter, r *http.Request, su *SessionUser) {
		q := r.URL.Query()
		status := q.Get("status")
		switch status {
		case "", "open", "resolved", "all":
		default:
			writeError(w, http.StatusBadRequest, "bad_status", "status must be open, resolved or all")
			return
		}
		limit, _ := strconv.Atoi(q.Get("limit"))
		offset, _ := strconv.Atoi(q.Get("offset"))
		res, err := d.Store.ListReports(r.Context(), store.ListReportsParams{Status: status, Limit: limit, Offset: offset})
		if err != nil {
			d.Logger.Printf("admin/reports/list: %v", err)
			writeError(w, http.StatusInternalServerError, "list_failed", "could not list reports")
			return
		}
		if limit <= 0 {
			limit = 50
		}
		if limit > 200 {
			limit = 200
		}
		if offset < 0 {
			offset = 0
		}
		writeJSON(w, http.StatusOK, listReportsResponse{Reports: res.Reports, Total: res.Total, Limit: limit, Offset: offset})
	})(w, r)
}

// A resolveReportRequest is the optional body of the resolve route.
type resolveReportRequest struct {
	Resolution string `json:"resolution"`
}

// handleAdminResolveReport resolves an open report with a note. It answers
// 204, 404 for an unknown report, and 409 if the report is resolved already.
func (d *HTTPDeps) handleAdminResolveReport(w http.ResponseWriter, r *http.Request) {
	RequireAdmin(d.Store, func(w http.ResponseWriter, r *http.Request, su *SessionUser) {
		id, err := uuid.Parse(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, "bad_id", "malformed report id")
			return
		}
		var req resolveReportRequest
		if r.ContentLength > 0 {
			if derr := decodeJSON(r, &req); derr != nil {
				writeError(w, http.StatusBadRequest, "bad_json", derr.Error())
				return
			}
		}
		resolution := strings.TrimSpace(req.Resolution)
		if utf8.RuneCountInString(resolution) > reportResolutionMax {
			writeError(w, http.StatusBadRequest, "too_long", "the resolution note is too long")
			return
		}
		switch err := d.Store.ResolveReport(r.Context(), id, su.UserID, resolution); {
		case err == nil:
			w.WriteHeader(http.StatusNoContent)
		case errors.Is(err, store.ErrNotFound):
			writeError(w, http.StatusNotFound, "report_not_found", "no report with that id")
		case errors.Is(err, store.ErrReportResolved):
			writeError(w, http.StatusConflict, "already_resolved", "the report is already resolved")
		default:
			d.Logger.Printf("admin/reports/resolve: %v", err)
			writeError(w, http.StatusInternalServerError, "resolve_failed", "could not resolve the report")
		}
	})(w, r)
}
