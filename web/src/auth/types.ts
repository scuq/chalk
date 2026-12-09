// chalk SPA -- auth state types.
//
// Phase 09b sub-step 5b: full session-aware auth flow.
//
// State machine:
//
//   bootstrapping ─── (fetch /me)
//        │
//        ├─── 200 (already logged in) ─────────────────────────▶ authed
//        │
//        ├─── 401 (no session) ────▶ login ◀───────┐
//        │                              │           │
//        │                              ▼           │ ("no account?
//        │                          (submit         │   register" link)
//        │                           login          │
//        │                           ceremony)      │
//        │                              │           │
//        │                              ▼           │
//        │                            authed        │
//        │                                          │
//        └─── (user clicks "register" link) ──▶ registering ──┘
//                                                  │
//                                                  ▼ (submit)
//                                          (register ceremony,
//                                           register/finish
//                                           Set-Cookies)
//                                                  │
//                                                  ▼
//                                          confirming-recovery
//                                                  │
//                                                  ▼ (clicks continue)
//                                                authed
//
// Notable changes from 09b-4:
//   - "transitional-handoff" stage is GONE. register/finish now
//     Set-Cookies, so after confirming recovery we go straight to
//     authed.
//   - "login" stage added. AuthGate renders LoginScreen here.
//   - "bootstrapping" now fetches /api/auth/me. The /me response
//     decides login vs authed. AuthConfig is fetched lazily by the
//     screen that needs it (RegisterScreen reads it for the dev/open
//     badges).

// AuthStage drives which screen renders. authed = show chat.
//
// Phase 09c-2 adds two new "URL-driven" stages:
//   - registering-from-invite: user landed at /?invite=<token>
//     AuthGate peeks the invite, pre-fills email + inviter info,
//     and renders RegisterFromInviteScreen. On success goes to
//     confirming-recovery (same as ordinary registration).
//   - verifying-email-change: user landed at /?verify_email=<token>
//     AuthGate calls /api/auth/verify-email-change/{token} on mount
//     and renders VerifyEmailChangeScreen with success/error UX.
//     Independent of session state (the token alone authorizes the
//     verify call; a logged-out user can also complete it).
//
// 31-13: "recovery-login" now renders RecoveryResetScreen -- the recovery
// phrase resets the password (and optionally TOTP) instead of merely signing
// in. It shows the freshly issued words itself, so the separate
// "regenerate-after-recovery" stage is gone.
export type AuthStage =
  | "bootstrapping"
  | "login"
  | "registering"
  | "registering-from-invite"
  | "verifying-email-change"
  | "confirming-recovery"
  | "recovery-login"
  | "offer-passkey-after-recovery"
  | "authed";

// AuthConfig mirrors the GET /api/auth/config response body. See
// internal/auth/http.go::configResponse for the wire shape.
export interface AuthConfig {
  rp_id: string;
  rp_name: string;
  open_registration: boolean;
  dev_mode: boolean;
  recovery_word_count: number;
  // att-4: whether the server has a Giphy API key configured. The composer
  // Giphy button is shown only when true. Per-user consent (prefs.giphy) is
  // separate and gates whether the picker/search actually run.
  giphy_enabled: boolean;
  // 57-2: whether the server's link-preview fetcher is available, and the
  // default domain whitelist. Per-user consent (prefs.linkpreview) and
  // overrides (prefs.linkpreviewDomains) are separate SPA-side concerns.
  linkpreview_enabled: boolean;
  linkpreview_domains: string[];
  // 80-12: whether ephemeral voice channels (guest magic links) are on.
  // Absent from older servers -> false.
  ephemeral_enabled?: boolean;
  // 129-1: the administrator's switch for the seasonal scene. Absent from
  // older servers -> on, which is the default.
  seasonal_decorations?: boolean;
  // 65-8: whether the server sends web push. Absent from older servers -> off.
  push_enabled?: boolean;
  // 139-1: true on a review instance for app review. Absent from older
  // servers -> false.
  review_mode?: boolean;
}

// RegistrationForm is the SPA-side draft state of the registration
// form. Lives in the reducer so re-renders preserve typing.
export interface RegistrationForm {
  username: string;
  displayName: string;
  email: string;
  inviteToken: string;
  showAdvanced: boolean;
  busy: boolean;
  // error is set when the most recent submit attempt failed. The
  // server's error code drives field-level vs general placement;
  // RegisterScreen branches on errorCode to render inline.
  errorCode: string | null;
  errorMessage: string | null;
}

export const initialRegistrationForm: RegistrationForm = {
  username: "",
  displayName: "",
  email: "",
  inviteToken: "",
  showAdvanced: false,
  busy: false,
  errorCode: null,
  errorMessage: null,
};

// LoginForm: SPA-side draft state of the login form.
export interface LoginForm {
  username: string;
  busy: boolean;
  errorCode: string | null;
  errorMessage: string | null;
}

export const initialLoginForm: LoginForm = {
  username: "",
  busy: false,
  errorCode: null,
  errorMessage: null,
};

// RegistrationResult: what register/finish returned. Held for the
// duration of the recovery screen so the user can see their identity
// AND copy the words. After auth_recovery_confirmed it's cleared
// (the words MUST NOT linger in state any longer).
//
// sessionExpiresAt is the cookie's TTL boundary, useful for UI
// "your session expires in X days" copy.
export interface RegistrationResult {
  userID: string;
  username: string;
  displayName: string;
  recoveryWords: string[];
  sessionExpiresAt: string;
}

// LoginResult: what authenticate/finish returned. Cookie is set by
// the server in the response headers; the SPA never sees the raw
// token, just the identity for display purposes.
export interface LoginResult {
  userID: string;
  username: string;
  displayName: string;
  role: string;
  sessionExpiresAt: string;
  // 31-9: set when the passkey was accepted but TOTP is still required.
  // The other identity fields are empty in that case; finish the login
  // via /api/auth/login/totp with this token.
  totpPending?: string;
}

// MeResponse: GET /api/auth/me when a valid session exists. Mirrors
// the server's meResponse shape.
export interface MeResponse {
  userID: string;
  username: string;
  displayName: string;
  role: string;
  email: string;
  emailVerifiedAt: string; // zero value: "0001-01-01T00:00:00Z"
  sessionExpiresAt: string;
  // 31-9: false = pre-cutover account; App routes to the migration wizard.
  // Optional: reducer paths that synthesize a MeResponse from registration/
  // login results omit it; the /me refetch carries the authoritative value.
  authV2Enrolled?: boolean;
  // 115-6: the frame around your own picture, "" for none. Optional for
  // the same reason as authV2Enrolled: the synthesized shapes omit it.
  avatarFrame?: string;
  // 152-2: your own persona, "" for the default. Optional for the same
  // reason as avatarFrame.
  persona?: string;
}

// AuthState is the auth-related slice of AppState. It's spread into
// AppState so existing reducers keep working without restructuring.
export interface AuthState {
  authStage: AuthStage;
  authConfig: AuthConfig | null;
  registration: RegistrationForm;
  registrationResult: RegistrationResult | null;
  login: LoginForm;
  // me holds the resolved identity once the user is authed. Drives
  // StatusBar display, app title bar, future settings panel. Null
  // when not authed.
  me: MeResponse | null;
  // Phase 09c-2 additions:
  inviteContext: InviteContext | null;
  verifyEmailChange: VerifyEmailChangeState | null;
  myInvites: MyInvitesState;
  emailChange: EmailChangeState;
  // 31-11: first-run admin enrollment driven by ?admin_token=<token>.
  // Holds the admin username the server confirmed is still claimable;
  // the token itself stays in the URL (signupV2Begin reads it there).
  // Non-null only while the claim wizard is on screen.
  adminClaimUsername: string | null;
}

// InviteContext holds the parsed ?invite=<token> URL parameter +
// the result of the peek call. Populated by AuthGate at bootstrap
// when the URL contains the param; consumed by
// RegisterFromInviteScreen. Cleared on auth_invite_context_cleared
// (the user dismissed the invite-driven flow) or on successful
// registration.
//
// peekStatus mirrors the server's "active" | "used" | "revoked" |
// "expired", plus the SPA-only "loading" (peek in flight) and
// "error" (peek failed -- token malformed or server unreachable).
// The RegisterFromInviteScreen branches on this to render the
// right UX: "active" → the actual form; others → an explanatory
// screen with a "register normally" or "back to login" escape.
export interface InviteContext {
  token: string;
  peekStatus: "loading" | "active" | "used" | "revoked" | "expired" | "error";
  // Populated once the peek call returns. Null while loading and
  // on most error cases.
  peek: PeekedInvite | null;
  // For peekStatus === "error". Empty string in success cases.
  errorMessage: string;
}

// PeekedInvite mirrors the server's peekInviteResponse plus the
// status field which is also in the wire body.
export interface PeekedInvite {
  email: string;
  inviterUsername: string;
  expiresAt: string;
}

// VerifyEmailChangeState drives VerifyEmailChangeScreen. Populated
// at bootstrap when ?verify_email=<token> is in the URL. The screen
// fires the verify call on mount and transitions through these
// states:
//   loading → success | failure
// `newEmail` is filled on success (from the server response) so
// the success copy can say "your email is now X".
export interface VerifyEmailChangeState {
  token: string;
  phase: "loading" | "success" | "failure";
  newEmail: string; // populated on success
  errorCode: string;
  errorMessage: string;
}

// MyInvitesState drives InvitesPanel. Holds the list of invites
// the user has issued plus the create-invite form state.
export interface MyInvitesState {
  // List of invites, newest-first per the server response. Null
  // means "not yet fetched"; empty array means "fetched, no invites".
  items: import("./api").InviteDTO[] | null;
  loading: boolean;
  // Top-level error (e.g. listing failed). Field-level errors on
  // create/revoke live in createForm.errorCode / lastRevokeError.
  loadError: string | null;

  // Create-invite form:
  createForm: {
    email: string;
    note: string;
    busy: boolean;
    errorCode: string | null;
    errorMessage: string | null;
  };

  // The token currently being revoked, if any. Used to disable just
  // the affected row's revoke button. Null when no revoke is in
  // flight. revokeError carries the most recent failure (if the
  // request failed) so the row can render a small inline message.
  revokingToken: string | null;
  revokeError: { token: string; code: string; message: string } | null;
}

export const initialMyInvitesState: MyInvitesState = {
  items: null,
  loading: false,
  loadError: null,
  createForm: {
    email: "",
    note: "",
    busy: false,
    errorCode: null,
    errorMessage: null,
  },
  revokingToken: null,
  revokeError: null,
};

// EmailChangeState drives the change-email form inside ProfilePanel.
// Distinct from VerifyEmailChangeState (which handles the click-
// the-link side); this is the "I want to start a change" side.
//
// After a successful submit, `pendingSummary` is populated so the
// panel can render "we sent a verification email to X. Click the
// link there to complete the change. Expires at Y." until the user
// either dismisses the panel or completes the verify (which the
// SPA learns about on the next /me refresh, not via WS).
export interface EmailChangeState {
  draft: string;            // text in the input field
  busy: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  // pendingSummary is set on a successful start. Held until panel
  // close + reopen, or user starts another change.
  pendingSummary: {
    newEmail: string;
    expiresAt: string;
  } | null;
}

export const initialEmailChangeState: EmailChangeState = {
  draft: "",
  busy: false,
  errorCode: null,
  errorMessage: null,
  pendingSummary: null,
};

export const initialAuthState: AuthState = {
  authStage: "bootstrapping",
  authConfig: null,
  registration: initialRegistrationForm,
  registrationResult: null,
  login: initialLoginForm,
  me: null,
  inviteContext: null,
  verifyEmailChange: null,
  myInvites: initialMyInvitesState,
  emailChange: initialEmailChangeState,
  adminClaimUsername: null,
};

// AuthAction is the union of all auth-related reducer actions.
// Kept in its own type so we can compose with AppState's Action.
export type AuthAction =
  | { kind: "auth_config_loaded"; config: AuthConfig }
  | { kind: "auth_config_failed"; message: string }
  // Registration:
  | { kind: "auth_form_change"; field: keyof RegistrationForm; value: string | boolean }
  | { kind: "auth_form_submit_start" }
  | { kind: "auth_form_submit_error"; code: string; message: string }
  | { kind: "auth_registered"; result: RegistrationResult }
  | { kind: "auth_recovery_confirmed" }
  // Login:
  | { kind: "auth_login_form_change"; field: keyof LoginForm; value: string }
  | { kind: "auth_login_submit_start" }
  | { kind: "auth_login_submit_error"; code: string; message: string }
  | { kind: "auth_logged_in"; result: LoginResult }
  // Session bootstrap + teardown:
  | { kind: "auth_me_loaded"; me: MeResponse }
  | { kind: "auth_me_absent" }
  | { kind: "auth_logged_out" }
  // Navigation:
  | { kind: "auth_go_register" }
  | { kind: "auth_go_login" }
  // Recovery reset (sub-step 6; reworked in 31-13):
  // username carries whatever was typed on the login screen so the reset
  // form can pre-fill it.
  | { kind: "auth_go_recovery"; username?: string }
  // The phrase reset the password (+ optionally TOTP), the server minted a
  // session, and the screen resolved the identity via /me.
  | { kind: "auth_recovery_reset_done"; me: MeResponse }
  | { kind: "auth_passkey_offer_done" }
  // ---- phase 09c-2: invites + email change -------------------------
  // URL-driven flows:
  | { kind: "auth_invite_detected"; token: string }
  | { kind: "auth_invite_peek_loaded"; peek: PeekedInvite; status: "active" | "used" | "revoked" | "expired" }
  | { kind: "auth_invite_peek_failed"; code: string; message: string }
  | { kind: "auth_invite_dismissed" } // user clicked "register normally" or similar
  | { kind: "auth_verify_email_detected"; token: string }
  | { kind: "auth_verify_email_succeeded"; userID: string; newEmail: string }
  // 115-6: PUT /api/auth/avatar-frame succeeded; patch me without a refetch.
  | { kind: "me_avatar_frame_set"; frame: string }
  // 152-2: PUT /api/auth/persona succeeded. Patch me without a refetch.
  | { kind: "me_persona_set"; persona: string }
  | { kind: "auth_verify_email_failed"; code: string; message: string }
  | { kind: "auth_verify_email_dismissed" }
  // InvitesPanel (in-chat) - listing + create + revoke:
  | { kind: "invites_load_start" }
  | { kind: "invites_load_succeeded"; items: import("./api").InviteDTO[] }
  | { kind: "invites_load_failed"; message: string }
  | { kind: "invites_create_form_change"; field: "email" | "note"; value: string }
  | { kind: "invites_create_submit_start" }
  | { kind: "invites_create_submit_error"; code: string; message: string }
  | { kind: "invites_create_submit_succeeded"; invite: import("./api").InviteDTO }
  | { kind: "invites_revoke_start"; token: string }
  | { kind: "invites_revoke_succeeded"; token: string }
  | { kind: "invites_revoke_failed"; token: string; code: string; message: string }
  | { kind: "invites_revoke_error_cleared" }
  // ProfilePanel (in-chat) - change-email form:
  | { kind: "email_change_draft_change"; value: string }
  | { kind: "email_change_submit_start" }
  | { kind: "email_change_submit_error"; code: string; message: string }
  | { kind: "email_change_submit_succeeded"; newEmail: string; expiresAt: string }
  | { kind: "email_change_dismissed" }
  // me-mutation: after verify-email-change succeeds, refresh /me
  // copy locally so the ProfilePanel updates without an extra
  // round-trip. Used by both the VerifyEmailChangeScreen success
  // path AND the in-chat panel if the user verifies in another tab.
  | { kind: "auth_me_email_updated"; newEmail: string }
  // 31-11: admin claim (URL-driven first-run enrollment). AuthGate
  // parsed ?admin_token=<token>, the server confirmed the account is
  // still claimable, and we drop the operator into the signup wizard
  // with the username fixed. Success transitions through
  // auth_registered → confirming-recovery like any other signup.
  | { kind: "auth_admin_claim_detected"; username: string };
