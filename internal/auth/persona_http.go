package auth

// 152-1: the persona. A user chooses the silhouette that other people see on
// their call tile while their camera is off.
//
// Endpoint:
//
//	PUT /api/auth/persona
//	{"persona": "agent-cat"}        -- one of Personas, "" for the default
//
// Auth: a session (RequireSession). The 200 body echoes the stored value:
//
//	{"persona": "agent-cat"}
//
// 4xx codes:
//
//	400 bad_json     -- the body is not the shape above
//	400 bad_persona  -- not a known persona name
//	401              -- no or expired session (RequireSession)
//
// The value is public and plaintext, the same as the avatar frame (see
// migration 0068). Other clients get it from the user directory. A change
// shows on their next directory fetch.

import (
	"errors"
	"net/http"

	"github.com/scuq/chalk/internal/store"
)

// Personas is the allowlist, with "" first. "" is the default persona
// (agent-male). The client list in web/src/avatars/personas.ts has the same
// names in the same order.
var Personas = []string{
	"",
	"agent-male",
	"agent-female",
	"agent-cat",
	"agent-trex",
	"agent-triceratops",
	"indy-male",
	"indy-female",
	"indy-cat",
	"investigator-male",
	"investigator-female",
	"hacker-male",
	"hacker-female",
	"space-officer-male",
	"space-officer-female",
}

// ValidPersona reports whether v is a persona the server will store.
func ValidPersona(v string) bool {
	for _, p := range Personas {
		if p == v {
			return true
		}
	}
	return false
}

type personaRequest struct {
	Persona string `json:"persona"`
}

type personaResponse struct {
	Persona string `json:"persona"`
}

func (d *HTTPDeps) handlePersonaPut(w http.ResponseWriter, r *http.Request, su *SessionUser) {
	var req personaRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", err.Error())
		return
	}
	if !ValidPersona(req.Persona) {
		writeError(w, http.StatusBadRequest, "bad_persona",
			"persona must be one of the known persona names, or empty for the default")
		return
	}
	if err := d.Store.UpdatePersona(r.Context(), su.UserID, req.Persona); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusUnauthorized, "no_session", "session user not found")
			return
		}
		d.Logger.Printf("persona: UpdatePersona: %v", err)
		writeError(w, http.StatusInternalServerError, "update_failed", "internal error")
		return
	}
	writeJSON(w, http.StatusOK, personaResponse{Persona: req.Persona})
}
