// chalk -- channel space-key distribution over the WebSocket.
//
// Thin glue between crypto/spacekey.ts and the server's channel-key frames
// (handled in internal/server/ws.go, phase 23c). Built on WSClient.request().
//
//   * publishChannelKey         -- upload ONE member's wrapped space key for
//     a channel + key_version. Used when wrapping the key for ourselves (on
//     channel create / first hold) and when auto-rewrapping for members who
//     don't have it yet.
//   * fetchChannelKey           -- fetch OUR OWN wrapped key for a channel +
//     key_version (the server only ever returns the caller's wrap). Returns
//     the {suite, blob} to hand to unwrapSpaceKey, or null if no wrap exists
//     yet (we must wait for an online member to wrap it for us).
//   * fetchChannelKeyRecipients -- list the member ids that already hold a
//     wrap for (channel, key_version), and under which wrap suite (82-6).
//     The caller diffs this against the channel member list to find who
//     still needs the key -- or whose wrap needs upgrading to a signed one.
//
// The server is a blind relay: these move opaque suite-tagged blobs; no key
// material is exposed to it. byte<->base64 is std (matches base64.StdEncoding).

import type { WrappedKey } from "./spacekey";

// Minimal shape of WSClient.request we depend on (mirrors IdentityTransport).
export interface ChannelKeyTransport {
  request<P, R = unknown>(type: string, payload?: P): Promise<R>;
}

const TYPE_PUBLISH_CHANNEL_KEY = "publish_channel_key";
const TYPE_FETCH_CHANNEL_KEY = "fetch_channel_key";
const TYPE_FETCH_CHANNEL_KEY_RECIPIENTS = "fetch_channel_key_recipients";
const TYPE_ROTATE_CHANNEL_KEY = "rotate_channel_key";
const TYPE_REMOVE_MEMBER = "remove_member";
const TYPE_ADD_MEMBER = "add_member";
const TYPE_DELETE_MESSAGE = "delete_message";
const TYPE_EDIT_MESSAGE = "edit_message";

interface PublishChannelKeyPayload {
  channel_id: string;
  key_version: number;
  recipient_id: string;
  wrap_suite: number;
  blob: string; // base64 std
}
interface PublishChannelKeyAck {
  channel_id: string;
  key_version: number;
  recipient_id: string;
}
interface FetchChannelKeyPayload {
  channel_id: string;
  key_version: number;
}
interface FetchChannelKeyAck {
  found: boolean;
  channel_id: string;
  key_version?: number;
  wrap_suite?: number;
  blob?: string;
}
interface FetchChannelKeyRecipientsPayload {
  channel_id: string;
  key_version: number;
}
interface FetchChannelKeyRecipientsAck {
  channel_id: string;
  key_version: number;
  recipients: string[];
  wrap_suites?: Record<string, number>; // 82-6; absent on older servers
}

/**
 * ChannelKeyRecipients is who already holds a wrap for a slot, and under which
 * wrap suite each one was produced (82-6). A recipient missing from `suites`
 * came from a pre-82-6 server that reports only ids -- suite unknown, which
 * the self-healing sweep must leave alone rather than "upgrade" blind.
 */
export interface ChannelKeyRecipients {
  ids: string[];
  suites: Map<string, number>;
}

/**
 * publishChannelKey uploads a wrapped space key for recipientID in
 * (channelID, keyVersion). Resolves on ack; rejects if the request fails
 * (e.g. not a member, recipient not a member).
 */
export async function publishChannelKey(
  ws: ChannelKeyTransport,
  channelID: string,
  keyVersion: number,
  recipientID: string,
  wrap: WrappedKey,
): Promise<void> {
  const payload: PublishChannelKeyPayload = {
    channel_id: channelID,
    key_version: keyVersion,
    recipient_id: recipientID,
    wrap_suite: wrap.suite,
    blob: bytesToBase64(wrap.blob),
  };
  await ws.request<PublishChannelKeyPayload, PublishChannelKeyAck>(TYPE_PUBLISH_CHANNEL_KEY, payload);
}

/**
 * fetchChannelKey returns OUR wrapped key for (channelID, keyVersion) as a
 * WrappedKey ready for unwrapSpaceKey, or null if none exists yet (waiting
 * for access) or the response is malformed.
 */
export async function fetchChannelKey(
  ws: ChannelKeyTransport,
  channelID: string,
  keyVersion: number,
): Promise<WrappedKey | null> {
  const ack = await ws.request<FetchChannelKeyPayload, FetchChannelKeyAck>(TYPE_FETCH_CHANNEL_KEY, {
    channel_id: channelID,
    key_version: keyVersion,
  });
  if (!ack.found || !ack.blob || typeof ack.wrap_suite !== "number") return null;
  let blob: Uint8Array;
  try {
    blob = base64ToBytes(ack.blob);
  } catch {
    return null;
  }
  if (blob.length === 0) return null;
  return { suite: ack.wrap_suite, blob };
}

/**
 * fetchChannelKeyRecipients returns who already holds a wrap for
 * (channelID, keyVersion) and under which suite. Empty if none / on a
 * missing field.
 */
export async function fetchChannelKeyRecipients(
  ws: ChannelKeyTransport,
  channelID: string,
  keyVersion: number,
): Promise<ChannelKeyRecipients> {
  const ack = await ws.request<FetchChannelKeyRecipientsPayload, FetchChannelKeyRecipientsAck>(
    TYPE_FETCH_CHANNEL_KEY_RECIPIENTS,
    { channel_id: channelID, key_version: keyVersion },
  );
  const ids = Array.isArray(ack.recipients) ? ack.recipients : [];
  const suites = new Map<string, number>();
  for (const id of ids) {
    const s = ack.wrap_suites?.[id];
    if (typeof s === "number" && s >= 1) suites.set(id, s);
  }
  return { ids, suites };
}

// ---- base64 (standard, with padding -- matches Go's base64.StdEncoding) ----

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

interface RotateChannelKeyPayload {
  channel_id: string;
  new_version?: number; // pre-83 two-step form
  expected_version?: number; // 83-5 atomic form
  wraps?: Array<{ recipient_id: string; wrap_suite: number; blob: string }>;
  omitted?: string[]; // 142-2: members left out until their identity is confirmed
}
interface RotateChannelKeyAck {
  channel_id: string;
  current_key_version: number;
}

/**
 * commitRotation asks the server to advance a channel's current key version to
 * newVersion (phase 25). Call this AFTER the new-version wraps have been
 * uploaded via publishChannelKey (ChannelCrypto.rotateChannelKey does that).
 * Resolves with the server's confirmed current version; rejects if the caller
 * isn't the creator or newVersion isn't current+1.
 */
export async function commitRotation(
  ws: ChannelKeyTransport,
  channelID: string,
  newVersion: number,
): Promise<number> {
  const ack = await ws.request<RotateChannelKeyPayload, RotateChannelKeyAck>(
    TYPE_ROTATE_CHANNEL_KEY,
    { channel_id: channelID, new_version: newVersion },
  );
  return ack.current_key_version;
}

/**
 * rotateChannelKeyAtomic (83-5) is the first-responder rotation: every
 * member's SIGNED wrap of the new key in one request, committed in one
 * server transaction against `expectedVersion`. Resolves with the new
 * current version; rejects with an Error whose message starts with
 * "stale_key_version" (naming the current version) when another responder
 * won -- the caller then fetches the winner's wrap instead of retrying.
 * `omitted` names the members that get no wrap (142-2). The wraps and
 * `omitted` together must be the whole roster.
 */
export async function rotateChannelKeyAtomic(
  ws: ChannelKeyTransport,
  channelID: string,
  expectedVersion: number,
  wraps: Array<{ recipientID: string; wrap: WrappedKey }>,
  omitted: string[] = [],
): Promise<number> {
  const ack = await ws.request<RotateChannelKeyPayload, RotateChannelKeyAck>(TYPE_ROTATE_CHANNEL_KEY, {
    channel_id: channelID,
    expected_version: expectedVersion,
    wraps: wraps.map((w) => ({
      recipient_id: w.recipientID,
      wrap_suite: w.wrap.suite,
      blob: bytesToBase64(w.wrap.blob),
    })),
    ...(omitted.length > 0 ? { omitted } : {}),
  });
  return ack.current_key_version;
}

/** staleRotationVersion extracts the current version a stale_key_version
 *  rejection names, or null when the error is something else. */
export function staleRotationVersion(err: unknown): number | null {
  const m = err instanceof Error ? /stale_key_version.*?(\d+)/.exec(err.message) : null;
  return m ? Number(m[1]) : null;
}

interface RemoveMemberPayload {
  channel_id: string;
  target_id: string;
}
interface RemoveMemberAck {
  channel_id: string;
  target_id: string;
}

/**
 * removeMember asks the server to remove targetID from a channel (member
 * removal + rotate-on-removal). Authz is server-enforced: the owner may remove
 * any non-owner; a non-owner may remove only themselves (leave). Resolves on
 * ack; rejects with the server's error (e.g. remove_forbidden, dm_no_removal).
 * The server flags the channel rotation_pending and prompts the owner to rotate.
 */
export async function removeMember(
  ws: ChannelKeyTransport,
  channelID: string,
  targetID: string,
): Promise<void> {
  await ws.request<RemoveMemberPayload, RemoveMemberAck>(TYPE_REMOVE_MEMBER, {
    channel_id: channelID,
    target_id: targetID,
  });
}

interface AddMemberPayload {
  channel_id: string;
  target_id: string;
}
interface AddMemberAck {
  channel_id: string;
  target_id: string;
}

/**
 * addMember asks the server to add targetID to a channel (add-member). Any
 * member may add (invite); the target must be a real user. Resolves on ack;
 * rejects with the server's error (e.g. already_member, dm_no_add). The new
 * member gets the CURRENT key via a key holder's reshare (forward-only access).
 */
export async function addMember(
  ws: ChannelKeyTransport,
  channelID: string,
  targetID: string,
): Promise<void> {
  await ws.request<AddMemberPayload, AddMemberAck>(TYPE_ADD_MEMBER, {
    channel_id: channelID,
    target_id: targetID,
  });
}

interface DeleteMessagePayload {
  channel_id: string;
  message_id: string;
  ts: number;
}
interface DeleteMessageAck {
  channel_id: string;
  message_id: string;
}

/**
 * deleteMessage asks the server to delete a message (governance prereq).
 * Authz is server-enforced and dictator-style: ONLY the channel owner may
 * delete. ts is the target message's server unix-millis. Resolves on ack
 * (including the idempotent re-delete case); rejects with the server's error
 * (e.g. delete_forbidden, message_not_found). The server scrubs the body and
 * pushes message_deleted to every member so clients tombstone the row.
 */
export async function deleteMessage(
  ws: ChannelKeyTransport,
  channelID: string,
  messageID: string,
  ts: number,
): Promise<void> {
  await ws.request<DeleteMessagePayload, DeleteMessageAck>(TYPE_DELETE_MESSAGE, {
    channel_id: channelID,
    message_id: messageID,
    ts,
  });
}

interface EditMessagePayload {
  channel_id: string;
  message_id: string;
  ts: number;
  body: string;
  key_version: number;
}
interface EditMessageAck {
  channel_id: string;
  message_id: string;
  edited_at: number;
}

/**
 * editMessage replaces a message's body with freshly encrypted content. Authz
 * is server-enforced: only the SENDER, only while the message is younger than
 * the edit window, and never on a deleted message. body/keyVersion come from
 * ChannelCrypto.encryptForChannel, so the server stores ciphertext exactly as
 * it does for a fresh send. Resolves on ack with the server's edited_at;
 * rejects with the server's error (e.g. edit_forbidden, message_not_found).
 * The server pushes message_edited to every member, including the editor's
 * own other tabs.
 */
export async function editMessage(
  ws: ChannelKeyTransport,
  channelID: string,
  messageID: string,
  ts: number,
  body: string,
  keyVersion: number,
): Promise<number> {
  const ack = await ws.request<EditMessagePayload, EditMessageAck>(TYPE_EDIT_MESSAGE, {
    channel_id: channelID,
    message_id: messageID,
    ts,
    body,
    key_version: keyVersion,
  });
  return ack.edited_at;
}
