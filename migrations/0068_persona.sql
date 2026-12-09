-- chalk -- migration 0068 (152-1: the persona)
--
-- The silhouette that other people see on this user's call tile while the
-- camera is off. '' is the default persona. Otherwise the value is a name
-- from the allowlist in internal/auth/persona_http.go. Public and plaintext,
-- the same as avatar_frame (0061). The length cap stops a request from
-- storing a long text. The client draws a name it does not know as the
-- default persona.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS persona TEXT NOT NULL DEFAULT '';

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_persona_len;
ALTER TABLE users
  ADD CONSTRAINT users_persona_len CHECK (char_length(persona) <= 24);
