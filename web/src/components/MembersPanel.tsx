// MembersPanel: in-chat overlay showing the active channel's members, each
// member's encryption-key status, and per-member out-of-band identity
// verification. Phases 23e (key status) + 24b (verification).
//
// Opened from the encryption lock in the channel header. Same overlay pattern
// as FriendsPanel/InvitesPanel: fixed card, click-outside + Escape to close.
//
// KEY STATUS (two truthful states):
//   * "has key" -- a wrapped channel key exists for that member.
//   * "waiting" -- no wrap exists for them yet.
//
// VERIFICATION (per member; 24b, extended 82-8): a badge shows this device's
// standing with that member's identity key --
//
//   no identity  they haven't published one
//   unverified   no pin at all
//   recognised   TOFU: this key is the one we saw before, uncompared (82-2)
//   verified     you compared the safety number out of band
//   changed      the pin was repudiated, or a verified digest no longer matches
//
// Click a member to open the verify view: a single shared safety number (8
// words by default, a 60-digit numeric on toggle) that BOTH of you compute
// identically. Compare it over a trusted channel (in person, a call); if it
// matches, mark verified (with an explicit confirm). A "changed" member must
// be re-verified, and 82-8 says so in a wall above the list rather than only
// in a badge -- it is the gravest thing this panel can report.
//
// 82-8 also adds the key-provenance line: where THIS device's copy of the
// channel key came from, recorded at adoption by crypto/channel-crypto.ts.
//
// Presentational: App owns the crypto, fetches recipients + computes each
// member's safety number / trust state / key provenance, and passes them in.

import { Avatar } from "./Avatar"; // 112-4
import type { AttachmentController } from "../attachments/pipeline"; // 112-4
import { useEffect, useState } from "preact/hooks";
import { nickTintStyle } from "../chat/nickcolor";
import type { ChannelMember, Friend, PresenceMap } from "../state/types";
import type { MemberTrust } from "../crypto/trust";
import type { KeyProvenanceLine } from "../chat/keyprovenance";

// 82-8: the panel's badge vocabulary is now the crypto path's own
// (crypto/trust.ts), rather than a UI-local one that could only say three
// things. The alias stays so the many call sites read unchanged.
export type MemberVerifyState = MemberTrust;

export interface MemberVerifyInfo {
  state: MemberVerifyState;
  words?: string[]; // absent for no_identity
  numeric?: string;
}

interface Props {
  channelName: string;
  // 112-4: profile pictures. The panel is always about one channel, and a
  // picture is encrypted under that channel's key, so this is the map for
  // this channel only -- no lookup, no cross-channel guessing.
  channelID?: string;
  avatars?: Record<string, string>;
  attachmentController?: AttachmentController;
  // 115-7: who is online, for the frames. Friends only (that is who the
  // presence map covers); anyone else's ring stays still.
  presence?: PresenceMap;
  members: ChannelMember[];
  recipients: Set<string>;
  ownUserID: string | null;
  weHoldKey: boolean;
  loading: boolean;
  resharing: boolean;
  // Phase 25-2: rotation (creator-only).
  isCreator: boolean;
  currentKeyVersion: number;
  rotating: boolean;
  // member removal
  rotationPending: boolean;
  isDM: boolean;
  onRemoveMember: (userID: string) => void;
  // add-member: friends not already in the channel + the add handler
  addableFriends: Friend[];
  onAddMember: (userID: string, handle: string) => void;
  // 47-5: nick colors, so a member reads the same here as in chat.
  // hueForHandle returns null when coloring is off or the handle has no
  // color; selfHue is the viewer's own. Both optional.
  hueForHandle?: (handle: string) => number | null;
  selfHue?: number | null;
  // per-member verification (keyed by userID); 24b
  verification: Record<string, MemberVerifyInfo>;
  verificationLoading: boolean;
  // 82-8: where this device's copy of the channel key came from. null when we
  // hold no key (the footer already says so).
  keyProvenance: KeyProvenanceLine | null;
  onMarkVerified: (userID: string) => void;
  onReshare: () => void;
  onRotate: () => void;
  onRefresh: () => void;
  onClose: () => void;
  // 80-12: opens the guest-link modal. Present only for the creator of an
  // ephemeral voice room; absent hides the button entirely.
  onOpenGuestInvites?: () => void;
  /**
   * 148-2: Starts the end of the room. Present only for the owner of a
   * temporary room. If it is absent, the "end room now" button does not show.
   */
  onEndRoom?: () => void;
  /**
   * 148-4: If this value changes to a non-zero number, the panel leaves any
   * verify view and opens the friend picker.
   */
  startAddingNonce?: number;
  /**
   * 148-4: Opens the friends panel on its "add" tab. If it is absent, the
   * "add a friend" button does not show.
   */
  onAddFriend?: () => void;
}

function verifyBadgeText(s: MemberVerifyState): string {
  switch (s) {
    case "verified": return "verified";
    case "changed": return "key changed";
    case "no_identity": return "no identity";
    // 82-8: "recognised" rather than "pinned" -- the user does not have to
    // know what a pin is to read it, and it says the honest thing: this device
    // has seen this key before, which is not the same as having checked it.
    case "pinned": return "recognised";
    default: return "unverified";
  }
}

function verifyBadgeClass(s: MemberVerifyState): string {
  switch (s) {
    case "verified": return "verified";
    case "changed": return "changed";
    case "no_identity": return "none";
    case "pinned": return "pinned";
    default: return "unverified";
  }
}

function verifyBadgeTitle(s: MemberVerifyState): string {
  switch (s) {
    case "verified":
      return "you compared this member's safety number out of band";
    case "changed":
      return "this member's identity key is not the one this device saw before -- do not trust it until you have compared the new safety number in person";
    case "no_identity":
      return "this member hasn't published an identity yet";
    case "pinned":
      return "this device has seen this key before and it hasn't changed, but nobody has compared it in person";
    default:
      return "view safety number / verify identity";
  }
}

export function MembersPanel({
  channelName,
  channelID, // 112-4
  avatars,
  attachmentController,
  presence,
  members,
  recipients,
  ownUserID,
  weHoldKey,
  loading,
  resharing,
  isCreator,
  currentKeyVersion,
  rotating,
  rotationPending,
  isDM,
  onRemoveMember,
  addableFriends,
  onAddMember,
  hueForHandle,
  selfHue,
  verification,
  verificationLoading,
  keyProvenance,
  onMarkVerified,
  onReshare,
  onRotate,
  onRefresh,
  onClose,
  onOpenGuestInvites,
  onEndRoom,
  startAddingNonce,
  onAddFriend,
}: Props) {
  // which member's verify view is open (null = the list)
  const [selected, setSelected] = useState<string | null>(null);
  // add-member: whether the friend-picker is expanded
  const [adding, setAdding] = useState(false);
  // 148-4: A non-zero change of the nonce opens the friend picker.
  useEffect(() => {
    if (startAddingNonce) {
      setSelected(null);
      setAdding(true);
    }
  }, [startAddingNonce]);
  // verify-view local UI: numeric toggle + the inline confirm step
  const [showNumeric, setShowNumeric] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selected) setSelected(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, selected]);

  // reset verify-view sub-state whenever the selected member changes
  useEffect(() => {
    setShowNumeric(false);
    setConfirming(false);
  }, [selected]);

  const sorted = [...members].sort((a, b) => a.handle.localeCompare(b.handle));
  const waitingCount = members.filter((m) => !recipients.has(m.userID)).length;
  // 82-8: the identity-changed wall. A repudiated pin is the one thing in this
  // panel that means "something is actively wrong", so it gets said at the top
  // in words rather than left to a badge halfway down a list.
  const changed = sorted.filter((m) => verification[m.userID]?.state === "changed");

  const selectedMember = selected ? members.find((m) => m.userID === selected) : undefined;
  const selectedInfo = selected ? verification[selected] : undefined;

  return (
    <div class="chalk-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        class="chalk-modal-card chalk-members-panel"
        role="dialog"
        aria-label="channel members, encryption status, and verification"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="chalk-members-header">
          <div class="chalk-members-title">
            {selectedMember ? (
              <button
                type="button"
                class="chalk-members-back"
                onClick={() => setSelected(null)}
                aria-label="back to members"
              >
                &lt; verify
              </button>
            ) : (
              <>members <span class="chalk-members-chan">{channelName}</span></>
            )}
          </div>
          <div class="chalk-members-header-actions">
            {!selectedMember && (
              <button
                type="button"
                class="chalk-members-refresh"
                onClick={onRefresh}
                disabled={loading}
                aria-label="refresh status"
                title="refresh status"
              >
                refresh
              </button>
            )}
            <button
              type="button"
              class="chalk-modal-close"
              onClick={onClose}
              aria-label="close"
            >
              x
            </button>
          </div>
        </div>

        {selectedMember ? (
          <VerifyView
            member={selectedMember}
            info={selectedInfo}
            showNumeric={showNumeric}
            onToggleNumeric={() => setShowNumeric((v) => !v)}
            confirming={confirming}
            onStartConfirm={() => setConfirming(true)}
            onCancelConfirm={() => setConfirming(false)}
            onConfirmVerified={() => {
              onMarkVerified(selectedMember.userID);
              setConfirming(false);
            }}
          />
        ) : (
          <>
            {changed.length > 0 && !verificationLoading && (
              <div class="chalk-identity-wall" role="alert" data-testid="identity-wall">
                <div class="chalk-identity-wall-title">identity changed</div>
                <div class="chalk-identity-wall-body">
                  {changed.length === 1
                    ? `${changed[0].handle}'s identity key is not the one this device saw before.`
                    : `${changed.length} members' identity keys are not the ones this device saw before.`}{" "}
                  That happens when someone reinstalls chalk — and it is also what
                  a tampered server looks like. Messages stay encrypted either
                  way, but until you compare the new safety number with them in
                  person or on a call, you can't tell which it is.
                </div>
                <div class="chalk-identity-wall-who">
                  {changed.map((m) => (
                    <button
                      key={m.userID}
                      type="button"
                      class="chalk-identity-wall-link"
                      onClick={() => setSelected(m.userID)}
                    >
                      check {m.handle}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div class="chalk-members-body">
              {loading ? (
                <div class="chalk-members-empty">checking key status...</div>
              ) : sorted.length === 0 ? (
                <div class="chalk-members-empty">no members</div>
              ) : (
                <ul class="chalk-members-list">
                  {sorted.map((m) => {
                    const hasKey = recipients.has(m.userID);
                    const isYou = ownUserID != null && m.userID === ownUserID;
                    const vinfo = verification[m.userID];
                    const vstate = vinfo?.state ?? "unverified";
                    const hue = isYou
                      ? (selfHue ?? null)
                      : m.handle
                        ? (hueForHandle?.(m.handle) ?? null)
                        : null;
                    return (
                      <li key={m.userID} class="chalk-members-row">
                        {/* 112-4: this channel's picture for this member. */}
                        {channelID && (
                          <Avatar
                            channelID={channelID}
                            attachmentID={avatars?.[m.userID] ?? null}
                            controller={attachmentController ?? null}
                            alt=""
                            size="row"
                            userID={m.userID} // 115-6
                            live={presence?.[m.userID] === "online"} // 115-7
                          />
                        )}
                        <span
                          class={`chalk-members-handle ${hue !== null ? "chalk-nick-tinted" : ""}`}
                          style={hue !== null ? nickTintStyle(hue) : undefined}
                        >
                          {m.handle}
                          {isYou && <span class="chalk-members-you"> (you)</span>}
                        </span>
                        <span class="chalk-members-badges">
                          {!isYou && (
                            <button
                              type="button"
                              class={"chalk-verify-badge chalk-verify-badge--" + verifyBadgeClass(vstate)}
                              onClick={() => setSelected(m.userID)}
                              disabled={vstate === "no_identity" || verificationLoading}
                              title={verifyBadgeTitle(vstate)}
                            >
                              {verificationLoading ? "..." : verifyBadgeText(vstate)}
                            </button>
                          )}
                          <span
                            class={
                              "chalk-members-status " +
                              (hasKey
                                ? "chalk-members-status--has"
                                : "chalk-members-status--waiting")
                            }
                            title={
                              hasKey
                                ? "a wrapped key exists for this member"
                                : "no key wrapped for this member yet"
                            }
                          >
                            {hasKey ? "has key" : "waiting"}
                          </span>
                          {/* Member removal: owner can remove non-owner members
                              (not on DMs, not the owner row). */}
                          {isCreator && !isDM && !isYou && (
                            <button
                              type="button"
                              class="chalk-members-remove"
                              onClick={() => onRemoveMember(m.userID)}
                              title="remove this member from the channel"
                              aria-label="remove member"
                            >
                              ✕
                            </button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {/* 80-12: guest links, creator-only on ephemeral rooms (the
                  prop is simply absent otherwise). */}
              {onOpenGuestInvites && (
                <div class="chalk-members-add">
                  <button
                    type="button"
                    class="chalk-members-add-toggle"
                    data-testid="members-guest-invites"
                    onClick={onOpenGuestInvites}
                  >
                    ⚷ guest links
                  </button>
                </div>
              )}
              {onEndRoom && (
                <div class="chalk-members-add">
                  <button
                    type="button"
                    class="chalk-members-add-toggle"
                    data-testid="members-end-room"
                    onClick={onEndRoom}
                  >
                    ✕ end room now
                  </button>
                </div>
              )}
              {!isDM && (
                <div class="chalk-members-add">
                  <button
                    type="button"
                    class="chalk-members-add-toggle"
                    data-testid="members-add-toggle"
                    onClick={() => setAdding((v) => !v)}
                  >
                    {adding ? "cancel" : "+ add member"}
                  </button>
                  {adding && (
                    <ul class="chalk-members-add-list">
                      {addableFriends.length === 0 ? (
                        <li class="chalk-members-add-empty">
                          no friends left to add
                          {/* 148-4: The user has no friend to add. Go to the add-friend tab. */}
                          {onAddFriend && (
                            <button
                              type="button"
                              class="chalk-members-add-friend"
                              data-testid="members-add-friend"
                              onClick={onAddFriend}
                            >
                              + add a friend
                            </button>
                          )}
                        </li>
                      ) : (
                        addableFriends.map((fr) => (
                          <li key={fr.userID}>
                            <button
                              type="button"
                              class="chalk-members-add-friend"
                              onClick={() => {
                                onAddMember(fr.userID, fr.handle);
                                setAdding(false);
                              }}
                            >
                              {fr.handle || fr.userID}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div class="chalk-members-footer">
              {keyProvenance && (
                <div
                  class={
                    "chalk-members-provenance" +
                    (keyProvenance.weak ? " chalk-members-provenance--weak" : "")
                  }
                  data-testid="key-provenance"
                  title={keyProvenance.title}
                >
                  this channel's key: {keyProvenance.text}
                </div>
              )}
              {weHoldKey ? (
                waitingCount > 0 ? (
                  <button
                    type="button"
                    class="chalk-members-reshare"
                    onClick={onReshare}
                    disabled={resharing}
                  >
                    {resharing
                      ? "re-sharing..."
                      : `re-share key to ${waitingCount} waiting member${waitingCount === 1 ? "" : "s"}`}
                  </button>
                ) : (
                  <span class="chalk-members-allset">all members have the key</span>
                )
              ) : (
                <span class="chalk-members-nokey">
                  you don't hold this channel's key yet
                </span>
              )}
              {isCreator && (
                <div class="chalk-members-rotate-row">
                  <button
                    type="button"
                    class="chalk-members-rotate"
                    onClick={onRotate}
                    disabled={rotating || !weHoldKey}
                    title={
                      weHoldKey
                        ? "mint a new channel key for the current members"
                        : "you need the current key before you can rotate"
                    }
                  >
                    {rotating ? "rotating..." : "rotate channel key"}
                  </button>
                  <span class="chalk-members-keyver">key v{currentKeyVersion}</span>
                </div>
              )}
              {rotationPending && (
                <div class="chalk-members-pending" title="a member was removed; the channel key is being rotated so they lose access to new messages">
                  {rotating
                    ? "rotating key..."
                    : isCreator
                      ? "key rotation pending"
                      : "key rotation pending (owner will rotate)"}
                </div>
              )}
              {!isDM && (
                <button
                  type="button"
                  class="chalk-members-leave"
                  onClick={() => ownUserID && onRemoveMember(ownUserID)}
                  disabled={isCreator}
                  title={
                    isCreator
                      ? "the owner can't leave their own channel"
                      : "leave this channel"
                  }
                >
                  leave channel
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function VerifyView({
  member,
  info,
  showNumeric,
  onToggleNumeric,
  confirming,
  onStartConfirm,
  onCancelConfirm,
  onConfirmVerified,
}: {
  member: ChannelMember;
  info: MemberVerifyInfo | undefined;
  showNumeric: boolean;
  onToggleNumeric: () => void;
  confirming: boolean;
  onStartConfirm: () => void;
  onCancelConfirm: () => void;
  onConfirmVerified: () => void;
}) {
  if (!info || info.state === "no_identity" || !info.words || !info.numeric) {
    return (
      <div class="chalk-verify-view">
        <div class="chalk-verify-empty">
          {member.handle} hasn't published an identity yet, so there's nothing to
          verify.
        </div>
      </div>
    );
  }

  const verified = info.state === "verified";
  const changed = info.state === "changed";

  return (
    <div class="chalk-verify-view">
      <div class="chalk-verify-intro">
        Compare this safety number with {member.handle} over a trusted channel
        (in person or a call). You should both see the same code. If it matches,
        mark them verified.
      </div>

      {changed && (
        <div class="chalk-verify-warn">
          {member.handle}'s identity key has changed since you last verified
          them. Only re-verify after confirming the new code out of band.
        </div>
      )}

      <div class="chalk-verify-code">
        {showNumeric ? (
          <div class="chalk-verify-numeric">{info.numeric}</div>
        ) : (
          <div class="chalk-verify-words">
            {info.words.map((w, i) => (
              <span key={i} class="chalk-verify-word">
                {w}
              </span>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        class="chalk-verify-toggle"
        onClick={onToggleNumeric}
      >
        {showNumeric ? "show words" : "show numeric"}
      </button>

      <div class="chalk-verify-actions">
        {verified ? (
          <div class="chalk-verify-state chalk-verify-state--verified">
            verified &#10003;
          </div>
        ) : confirming ? (
          <div class="chalk-verify-confirm">
            <div class="chalk-verify-confirm-text">
              I compared this code with {member.handle} out of band and it
              matches.
            </div>
            <div class="chalk-verify-confirm-buttons">
              <button
                type="button"
                class="chalk-verify-confirm-yes"
                onClick={onConfirmVerified}
              >
                confirm
              </button>
              <button
                type="button"
                class="chalk-verify-confirm-no"
                onClick={onCancelConfirm}
              >
                cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            class="chalk-verify-mark"
            onClick={onStartConfirm}
          >
            {changed ? "re-verify" : "mark as verified"}
          </button>
        )}
      </div>
    </div>
  );
}
