// chalk-web -- 152-2: set the persona of the signed-in user.
//
//   PUT /api/auth/persona   {"persona": "agent-cat"}   -- "" for the default
//
// The call needs a session. The server holds the allowlist. For a name it
// does not know, the server answers 400 bad_persona, and parseAuthResponse
// turns that into an error that the picker shows.

import { parseAuthResponse } from "./signup-v2-api";

export async function setPersona(persona: string): Promise<string> {
  const resp = await fetch("/api/auth/persona", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ persona }),
  });
  const body = await parseAuthResponse<{ persona: string }>(resp);
  return body.persona ?? "";
}
