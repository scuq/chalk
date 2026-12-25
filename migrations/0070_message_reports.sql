-- chalk -- migration 0070 (162-1: report a message)
--
-- A member reports one message to the operator. The server cannot read the
-- message, so a report holds only ids, a reason, a note, and an optional
-- excerpt. The excerpt is the plaintext that the reporter chose to share.
-- The server stores it as given and cannot check it against the ciphertext.
--
-- reporter_id, reported_user_id, and resolved_by reference users(id) with
-- ON DELETE SET NULL. A deletion of an account (161) never blocks, and the
-- report stays with the name removed. This is the lesson of 0069.
--
-- channel_id, message_id, and message_ts have no foreign key. Messages are
-- partitioned, and a report outlives a purged channel as a record of the
-- operator.
--
-- The partial unique index allows one open report for each reporter and
-- message. After the operator resolves it, the same reporter can report the
-- message again.

CREATE TABLE IF NOT EXISTS message_reports (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id      UUID        REFERENCES users(id) ON DELETE SET NULL,
  reported_user_id UUID        REFERENCES users(id) ON DELETE SET NULL,
  channel_id       UUID        NOT NULL,
  message_id       UUID        NOT NULL,
  message_ts       TIMESTAMPTZ NOT NULL,
  reason           TEXT        NOT NULL,
  note             TEXT        NOT NULL DEFAULT '',
  excerpt          TEXT        NOT NULL DEFAULT '',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at      TIMESTAMPTZ,
  resolved_by      UUID        REFERENCES users(id) ON DELETE SET NULL,
  resolution       TEXT        NOT NULL DEFAULT '',
  CONSTRAINT message_reports_reason_valid
    CHECK (reason IN ('spam', 'harassment', 'illegal', 'other')),
  CONSTRAINT message_reports_note_len CHECK (char_length(note) <= 1000),
  CONSTRAINT message_reports_excerpt_len CHECK (char_length(excerpt) <= 4000),
  CONSTRAINT message_reports_resolution_len CHECK (char_length(resolution) <= 1000)
);

CREATE UNIQUE INDEX IF NOT EXISTS message_reports_one_open_idx
  ON message_reports (reporter_id, message_id)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS message_reports_open_idx
  ON message_reports (created_at DESC)
  WHERE resolved_at IS NULL;
