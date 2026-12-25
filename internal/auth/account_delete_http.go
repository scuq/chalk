package auth

// 161-2: self-service account deletion (docs/phases/PHASE-161-ACCOUNT.md).
// The endpoint checks the proof of the user, calls the shared deletion
// routine of the store, and then announces the result.

import (
	"errors"
	"net/http"
	"strings"

	"github.com/scuq/chalk/internal/store"
)

// A deleteAccountRequest is the body of DELETE /api/auth/account. It holds the
// step-up proof (the password proof and a TOTP code) and ConfirmUsername, the
// username of the account that the user types to confirm.
type deleteAccountRequest struct {
	stepUpFields
	ConfirmUsername string `json:"confirm_username"`
}

// handleDeleteAccount deletes the account of the signed-in user. It handles
// DELETE /api/auth/account and answers 204 with no body. It clears the
// session cookie.
//
// The handler does these checks in order. The first check that fails ends
// the request.
//
//  1. The body must be JSON with no unknown fields, or the answer is 400
//     bad_json.
//  2. ConfirmUsername must equal the username of the session, with no case
//     difference and no space at the ends, or the answer is 400
//     confirm_mismatch.
//  3. The account must have a user_auth row and a confirmed TOTP secret, or
//     the answer is 409 step_up_unavailable.
//  4. [HTTPDeps.requireStepUp] must accept the password proof and a live TOTP
//     code. Its errors are 401 invalid_credentials, totp_required, and
//     invalid_totp, and 429 totp_locked. If [HTTPDeps.ReviewMode] is true,
//     only the password proof is necessary, and its error is 401
//     invalid_credentials.
//
// Check 3 closes two carve-outs of requireStepUp. That function lets an
// account with no user_auth row pass with no proof, and an account with an
// unconfirmed TOTP secret pass with the password alone. A deletion cannot be
// undone, so it never takes these paths.
//
// Then the handler calls [store.Store.PurgeUser]. If the user is the instance
// admin, the answer is 409 cannot_delete_admin. If the user row does not
// exist, the handler clears the cookie and the answer is 401 invalid_session.
// Other errors give 500 delete_failed. The handler does not add the email of
// the user to the blacklist.
//
// After the commit, the handler closes the WebSocket connections of the user,
// calls OnAccountDeleted, and writes the log line account_deleted. The
// sessions go with the user row through the cascade, so the old cookie gets
// 401 on the next request.
func (d *HTTPDeps) handleDeleteAccount(w http.ResponseWriter, r *http.Request, su *SessionUser) {
	const logPrefix = "account/delete"
	var req deleteAccountRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", err.Error())
		return
	}
	if !strings.EqualFold(strings.TrimSpace(req.ConfirmUsername), su.Username) {
		writeError(w, http.StatusBadRequest, "confirm_mismatch",
			"type your user name to confirm")
		return
	}

	// Deny the two carve-outs of requireStepUp: no user_auth row, and no
	// confirmed TOTP secret. See the doc comment of this function.
	ua, err := d.Store.GetUserAuth(r.Context(), su.UserID)
	switch {
	case errors.Is(err, store.ErrNotFound) || (err == nil && !ua.TOTPConfirmed()):
		writeError(w, http.StatusConflict, "step_up_unavailable",
			"set a password and a two-factor code before you delete the account")
		return
	case err != nil:
		d.Logger.Printf("%s: GetUserAuth: %v", logPrefix, err)
		writeError(w, http.StatusInternalServerError, "lookup_failed", "internal error")
		return
	}
	// 161-2: on a review instance the reviewer has no TOTP code, so the
	// deletion takes the password proof alone. This is the same rule as the
	// 139-1 password login. Check 3 above still applies.
	if d.ReviewMode {
		if !checkStepUpProof(w, ua, req.stepUpFields) {
			return
		}
	} else if !d.requireStepUp(w, r, logPrefix, su.UserID, req.stepUpFields) {
		return
	}

	ad, err := d.Store.PurgeUser(r.Context(), su.UserID)
	switch {
	case err == nil:
	case errors.Is(err, store.ErrCannotModifyAdmin):
		writeError(w, http.StatusConflict, "cannot_delete_admin",
			"the instance admin cannot delete the account here")
		return
	case errors.Is(err, store.ErrNotFound):
		ClearSessionCookie(w)
		writeError(w, http.StatusUnauthorized, "invalid_session", "the account no longer exists")
		return
	default:
		d.Logger.Printf("%s: %v", logPrefix, err)
		writeError(w, http.StatusInternalServerError, "delete_failed", "could not delete the account")
		return
	}

	// The commit is done. Close the sockets first, then announce. Both steps
	// are best-effort and cannot undo the deletion.
	if d.Kicker != nil {
		d.Kicker.CloseConnsForUser(su.UserID.String(), errors.New("account deleted"))
	}
	if d.OnAccountDeleted != nil {
		d.OnAccountDeleted(ad)
	}
	d.secLog("account_deleted user=%s left=%d handed_over=%d purged=%d review=%t ip=%s",
		su.UserID, len(ad.Left), len(ad.HandedOver), len(ad.Purged), d.ReviewMode, clientIPString(r))
	ClearSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}
