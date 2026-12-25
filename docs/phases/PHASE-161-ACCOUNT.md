# Phase 161 — account: a user deletes their own account

This phase lets a user delete their own account in the app. It also fixes the admin purge for a user with a DM. This document is the plan and the slice record.

**Status:** in progress: 161-1 and 161-2 built (2026-12-25, not committed); 161-3 not started.
**Tags:** `#accountdelete` → `tools/where.sh -g accountdelete`

## The problem

Apple guideline 5.1.1(v) says that an app that lets a user create an account must also let the user delete it in the app. chalk had no self-service deletion. Apple can reject the iOS app for this. See "Risk outside this phase" in [PHASE-139-REVIEW.md](PHASE-139-REVIEW.md) and the entry in [../open-items.md](../open-items.md).

The only deletion was the admin purge (`DELETE /api/admin/users/{id}`). It had a defect that this phase found. The admin purge failed for every user who had a DM. The cascade left a DM with one member, and the deferred trigger `check_dm_cardinality` (migration 0010, narrowed in 0050) rolled back the whole delete with "DM channel must have exactly 2 members, found 1". A store test confirmed this on 2026-12-25.

## The design

The user chose these rules on 2026-12-25. Self-service deletion and the admin purge share one store routine, `deleteUserTx`, so the DM defect is fixed for both.

- Messages and attachments of the user stay in the history of the other members. They become anonymous. The devices cascade sets `messages.sender_device_id` to NULL. Attachments have no foreign key and stay. Rejected: delete all messages of the user, because the other members get holes in their history. Rejected: keep the messages and drop the files.
- A channel that the user owns passes to the next member. The next owner is the non-guest member with the role admin first, then the member with the earliest `joined_at`, then the lowest `user_id`. Both `channel_members.role` and `channels.created_by` move, because owner checks in `ws.go` read the role, and governance and `rotate_needed` read `channels.created_by`. If no non-guest member is left, chalk purges the channel with its guests. Rejected: refuse the deletion until the user settles the owned channels. Rejected: delete all owned channels.
- The DMs of the user are purged for both sides with the existing channel purge. A DM must keep exactly two members at commit. Rejected: keep a DM with one member, because this relaxes the two-member rule and every code path that assumes a DM peer.
- The email of the user is not blacklisted on self-deletion, so the person can sign up again. The admin purge keeps its blacklist step. Its handler does not change.
- The instance admin cannot delete themselves (`ErrCannotModifyAdmin` and the database guard). The admin leaves through `chalkctl`. Guests have no self-service deletion.
- Migration 0069 drops the foreign keys `proposals.created_by`, `proposal_votes.voter_id`, and `proposal_eligibility.voter_id`. They referenced `users(id)` with NO ACTION and blocked a user delete. The rows keep the old user id, the same as `messages.deleted_by`. The eligibility snapshot and the cast votes of an open proposal do not change when a voter is deleted. This keeps the frozen denominator rule of migration 0036.
- For each non-DM channel that the user leaves, including a channel that passes to another owner, the routine deletes the key wraps of the user at all versions. It marks the channel `rotation_pending` from `current_key_version`. These are the steps of `RemoveMember` (83-5).

## Slices

- **161-1 store (built).** `deleteUserTx` in `internal/store/account_delete.go`, `PurgeUser` on top of it, `purgeChannelTx` split from `PurgeChannel`, migration 0069, and `TestPurgeUserAccountDeletion`. The routine returns an `AccountDeletion`: the channels that the user left, the hand-overs, and the purged channels. It does not announce anything.
- **161-2 endpoint (built).** `DELETE /api/auth/account` in `internal/auth/account_delete_http.go`, the announcements in `internal/server/account_delete.go`, and the same announcements in the admin purge. The handler does these checks in order:
  1. The body must be JSON with no unknown fields (400 `bad_json`).
  2. `confirm_username` must equal the username of the session, with no case difference and no space at the ends (400 `confirm_mismatch`).
  3. The account must have a `user_auth` row and a confirmed TOTP secret (409 `step_up_unavailable`). This closes the two carve-outs of `requireStepUp`. It lets an account with no `user_auth` row pass with no proof, and an account with an unconfirmed TOTP secret pass with the password alone. A deletion cannot be undone, so it never takes those paths.
  4. `requireStepUp` (`internal/auth/stepup.go`) must accept the password proof and a live TOTP code (401 `invalid_credentials`, `totp_required`, or `invalid_totp`, or 429 `totp_locked`).

  Then the handler calls `PurgeUser`. The instance admin gets 409 `cannot_delete_admin`. A user row that is gone gets 401 `invalid_session`. After the commit, the handler closes the websockets (`Kicker.CloseConnsForUser`), calls the hook `HTTPDeps.OnAccountDeleted`, writes the security-log line `account_deleted`, clears the cookie, and answers 204. The sessions go with the user row through the cascade, so the old cookie gets 401 on the next request.

  `Server.AnnounceAccountDeletion` is the hook that `cmd/chalkd` wires in. It is best-effort and uses its own 15 s context. It publishes these events:
  - `channel_event` "deleted" for each channel in `Purged`, and it closes the guest connections, as the ephemeral purge path in `internal/server/ephemeral_ws.go` does.
  - A voice "left" push for each row in `VoiceLeft`, if voice is on.
  - `member_removed` to the remaining members and `rotate_needed` to `channels.created_by` for each channel in `Left`, as `handleRemoveMember` in `ws.go` does.

  There is no event kind for a change of owner. For a channel that passed to a new owner, `channels.created_by` is already the new owner, so the summary in `member_removed` carries the new owner.

  The store now returns the voice rows. `deleteUserTx` deletes the `voice_participants` rows of the user itself, just before the user row, and returns them in `AccountDeletion.VoiceLeft`. The cascade of the user row would delete them with no trace, and then nothing after the commit could find them to push "left". The rows of purged channels are already gone with the channel.

  The admin purge handler calls the hook after the commit. It also closes the sockets of the user a second time. The first close, before the purge, stays. The second catches a socket that reconnected while the purge ran. The blacklist step does not change.

- **161-3 web page (not started).** A "Delete account" section in `web/src/components/SecurityPanel.tsx`. It uses `StepUpPrompt`, and the user types the handle to confirm. After the delete, the page clears the IndexedDB caches and signs out. The iOS app shows the section because it loads the server page in a `WKWebView`.

  The slice must also fix a known gap of 161-2. The web client does not adopt `created_by` from a `member_removed` summary. `App.tsx` updates only the roster and the rotation flag there, and the `channel_event` "updated" path adopts only names. Until a member reconnects and lists the channels again, their client still shows the deleted user as the owner. 161-3 fixes this on the client.

## Open decision

On a review instance (`HTTPDeps.ReviewMode`, phase 139), password login skips TOTP, and the reviewer gets no TOTP code. The reviewer cannot pass the step-up of the deletion. Not decided: if the deletion must accept the password alone in review mode. The user decides. Until then the endpoint has no review-mode path.

## Open checks

- Delete an account in the iOS app on a device.
- Confirm that the remaining members see the departure, and that the next send rotates the key.
- Delete an account while it is in an active voice call. Confirm that the other people in the call see the user leave.
