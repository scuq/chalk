// 161-3: the text rules of the delete-account view in SecurityPanel.
// The functions have no UI state, so the tests can run them without a browser.
import { SignupApiError } from "./signup-v2-api";

// deleteNameMatchesUsername reports whether the typed name confirms the
// deletion. Spaces at the ends and letter case do not count, and an empty
// text never matches. The server applies the same rule to confirm_username.
export function deleteNameMatchesUsername(typed: string, username: string): boolean {
  const t = typed.trim();
  return t.length > 0 && t.toLowerCase() === username.toLowerCase();
}

// deleteAccountError returns the message for a failed deletion. Each message
// says that the account was not deleted, or says what the user must do. A
// code that the function does not know gets the server text after a fixed
// prefix. An error that is not a SignupApiError is logged and gets a general
// message.
export function deleteAccountError(e: unknown): string {
  if (!(e instanceof SignupApiError)) {
    console.error("delete account:", e);
    return "Something went wrong. Your account was not deleted. Please try again.";
  }
  switch (e.code) {
    case "invalid_credentials":
      return "That password is incorrect. Your account was not deleted.";
    case "totp_required":
    case "invalid_totp":
      return "That code didn't match. Wait for the next code and try again.";
    case "totp_locked":
      return "Too many wrong codes. Wait a few minutes and try again.";
    case "confirm_mismatch":
      return "The user name you typed does not match. Type it again.";
    case "step_up_unavailable":
      return "Set a password and two-factor codes before you delete the account.";
    case "cannot_delete_admin":
      return "The admin account of this server cannot be deleted here. The server operator removes it.";
    case "invalid_session":
      return "You are signed out. Sign in again to delete the account.";
    default:
      return "Your account was not deleted: " + e.message;
  }
}
