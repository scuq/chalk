package store

// 162-1: reports of a message (docs/phases/PHASE-162-REPORT.md).
//
// A member reports one message to the operator of the server. The server
// cannot read a message, so a report holds ids, a reason, and a note. It
// holds an excerpt only if the reporter chose to share the text. The server
// stores the excerpt as given and cannot check it against the ciphertext.

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Errors that [Store.CreateReport] and [Store.ResolveReport] return.
var (
	// ErrAlreadyReported means the reporter already has an open report for the message.
	ErrAlreadyReported = errors.New("message already reported")
	// ErrReportOwn means the reporter sent the message.
	ErrReportOwn = errors.New("cannot report your own message")
	// ErrReportResolved means the report has a resolution already.
	ErrReportResolved = errors.New("report already resolved")
)

// ReportReasons holds the accepted values of a report reason. The database
// check constraint message_reports_reason_valid holds the same values.
var ReportReasons = map[string]bool{"spam": true, "harassment": true, "illegal": true, "other": true}

// A CreateReportInput holds the fields of a new report. Excerpt is empty if
// the reporter did not share the text.
type CreateReportInput struct {
	ReporterID uuid.UUID
	ChannelID  uuid.UUID
	MessageID  uuid.UUID
	MessageTS  time.Time
	Reason     string
	Note       string
	Excerpt    string
}

// A Report is one row of message_reports, with the user names and the channel
// name that the admin list joins. The JSON tags are the admin API.
//
// ReporterID, ReportedUserID, and ResolvedBy are nil after the user account
// is deleted. ReportedUserID is also nil if the sender device is gone when the
// reporter files the report. The name fields are empty then, and for a
// deleted channel ChannelName is empty. ResolvedAt is nil while the report is
// open.
type Report struct {
	ID               uuid.UUID  `json:"id"`
	ReporterID       *uuid.UUID `json:"reporter_id"`
	ReporterName     string     `json:"reporter_username"`
	ReportedUserID   *uuid.UUID `json:"reported_user_id"`
	ReportedUserName string     `json:"reported_username"`
	ChannelID        uuid.UUID  `json:"channel_id"`
	ChannelName      string     `json:"channel_name"`
	MessageID        uuid.UUID  `json:"message_id"`
	MessageTS        time.Time  `json:"message_ts"`
	Reason           string     `json:"reason"`
	Note             string     `json:"note"`
	Excerpt          string     `json:"excerpt"`
	CreatedAt        time.Time  `json:"created_at"`
	ResolvedAt       *time.Time `json:"resolved_at"`
	ResolvedBy       *uuid.UUID `json:"resolved_by"`
	Resolution       string     `json:"resolution"`
}

// CreateReport stores a new report and returns its id.
//
// The server, and not the caller, finds the reported user: it is the sender
// of the message. The function returns:
//
//   - ErrMessageNotFound if the message does not exist, or is in another channel
//   - ErrNotAMember if the reporter is not a member of the channel
//   - ErrReportOwn if the reporter sent the message
//   - ErrAlreadyReported if the reporter has an open report for the message
//
// It also returns an error if Reason is not in [ReportReasons].
func (s *Store) CreateReport(ctx context.Context, in CreateReportInput) (uuid.UUID, error) {
	if !ReportReasons[in.Reason] {
		return uuid.Nil, fmt.Errorf("CreateReport: unknown reason %q", in.Reason)
	}
	m, err := s.GetMessageAtWireTS(ctx, in.MessageTS, in.MessageID)
	if errors.Is(err, ErrNotFound) || (err == nil && m.ChannelID != in.ChannelID) {
		return uuid.Nil, ErrMessageNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("load message: %w", err)
	}
	ok, err := s.IsMember(ctx, in.ChannelID, in.ReporterID)
	if err != nil {
		return uuid.Nil, fmt.Errorf("check membership: %w", err)
	}
	if !ok {
		return uuid.Nil, ErrNotAMember
	}
	if m.SenderUserID == in.ReporterID {
		return uuid.Nil, ErrReportOwn
	}
	var reported *uuid.UUID
	if m.SenderUserID != uuid.Nil {
		u := m.SenderUserID
		reported = &u
	}
	var id uuid.UUID
	err = s.Pool.QueryRow(ctx,
		`INSERT INTO message_reports
		   (reporter_id, reported_user_id, channel_id, message_id, message_ts, reason, note, excerpt)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		 ON CONFLICT (reporter_id, message_id) WHERE resolved_at IS NULL DO NOTHING
		 RETURNING id`,
		in.ReporterID, reported, in.ChannelID, in.MessageID, m.TS, in.Reason, in.Note, in.Excerpt,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrAlreadyReported
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert report: %w", err)
	}
	return id, nil
}

// ListReportsParams selects reports for [Store.ListReports]. Status is
// "open" (the default if empty), "resolved", or "all". A Limit of zero or
// less gives 50, and a Limit above 200 gives 200. A negative Offset gives 0.
type ListReportsParams struct {
	Status string
	Limit  int
	Offset int
}

// A ListReportsResult holds one page of reports, newest first, and Total, the
// number of all reports that match the status.
type ListReportsResult struct {
	Reports []Report
	Total   int
}

// ListReports returns one page of reports, newest first. It returns an error
// if Status is not one of the values of [ListReportsParams].
func (s *Store) ListReports(ctx context.Context, p ListReportsParams) (ListReportsResult, error) {
	limit := p.Limit
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	offset := p.Offset
	if offset < 0 {
		offset = 0
	}
	var where string
	switch p.Status {
	case "", "open":
		where = `WHERE r.resolved_at IS NULL`
	case "resolved":
		where = `WHERE r.resolved_at IS NOT NULL`
	case "all":
	default:
		return ListReportsResult{}, fmt.Errorf("ListReports: unknown status %q", p.Status)
	}

	res := ListReportsResult{Reports: []Report{}}
	err := s.withTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM message_reports r `+where).Scan(&res.Total); err != nil {
			return fmt.Errorf("count reports: %w", err)
		}
		rows, err := tx.Query(ctx,
			`SELECT r.id, r.reporter_id, COALESCE(ru.username::text, ''),
			        r.reported_user_id, COALESCE(tu.username::text, ''),
			        r.channel_id, COALESCE(c.name, ''),
			        r.message_id, r.message_ts, r.reason, r.note, r.excerpt,
			        r.created_at, r.resolved_at, r.resolved_by, r.resolution
			   FROM message_reports r
			   LEFT JOIN users ru ON ru.id = r.reporter_id
			   LEFT JOIN users tu ON tu.id = r.reported_user_id
			   LEFT JOIN channels c ON c.id = r.channel_id
			 `+where+`
			  ORDER BY r.created_at DESC, r.id
			  LIMIT $1 OFFSET $2`,
			limit, offset)
		if err != nil {
			return fmt.Errorf("list reports: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var r Report
			if err := rows.Scan(&r.ID, &r.ReporterID, &r.ReporterName,
				&r.ReportedUserID, &r.ReportedUserName,
				&r.ChannelID, &r.ChannelName,
				&r.MessageID, &r.MessageTS, &r.Reason, &r.Note, &r.Excerpt,
				&r.CreatedAt, &r.ResolvedAt, &r.ResolvedBy, &r.Resolution); err != nil {
				return fmt.Errorf("scan report: %w", err)
			}
			res.Reports = append(res.Reports, r)
		}
		return rows.Err()
	})
	if err != nil {
		return ListReportsResult{}, err
	}
	return res, nil
}

// ResolveReport marks an open report as resolved by the administrator adminID,
// with a note. It returns ErrNotFound if no report has the id, and
// ErrReportResolved if the report is resolved already.
func (s *Store) ResolveReport(ctx context.Context, id, adminID uuid.UUID, resolution string) error {
	return s.withTx(ctx, func(tx pgx.Tx) error {
		var resolved *time.Time
		err := tx.QueryRow(ctx,
			`SELECT resolved_at FROM message_reports WHERE id = $1 FOR UPDATE`, id,
		).Scan(&resolved)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock report: %w", err)
		}
		if resolved != nil {
			return ErrReportResolved
		}
		if _, err := tx.Exec(ctx,
			`UPDATE message_reports
			    SET resolved_at = now(), resolved_by = $2, resolution = $3
			  WHERE id = $1`,
			id, adminID, resolution,
		); err != nil {
			return fmt.Errorf("resolve report: %w", err)
		}
		return nil
	})
}
