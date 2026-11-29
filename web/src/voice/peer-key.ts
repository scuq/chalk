// 142-4: the Ed25519 key that checks the signed fingerprints of a peer.
//
// Both call engines get the key from here. A member uses the pin store, so a
// key that replaced the pinned one is refused. A guest has no pins and holds
// the first key of each person for the session.

import { fetchIdentity, type IdentityTransport } from "../crypto/identity-sync";
import { fetchTrustedIdentity, trusted } from "../crypto/trust";

/** PeerKeyResolver returns the key to check a peer with, or null if no key can be trusted. */
export type PeerKeyResolver = (userID: string) => Promise<Uint8Array | null>;

/** pinnedPeerKey is the resolver of a member. A changed identity gives null until the user confirms it. */
export function pinnedPeerKey(ws: IdentityTransport): PeerKeyResolver {
  return async (userID) => {
    const seen = await fetchTrustedIdentity(ws, userID);
    return seen && trusted(seen.pin) ? seen.identity.ed25519Public : null;
  };
}

/**
 * sessionPeerKey is the resolver of a guest. It holds the first key of each
 * person, and it never asks again for a person that it knows. The caller must
 * keep one resolver for the session and not one for each call.
 */
export function sessionPeerKey(ws: IdentityTransport): PeerKeyResolver {
  const held = new Map<string, Promise<Uint8Array | null>>();
  return async (userID) => {
    let pending = held.get(userID);
    if (!pending) {
      pending = fetchIdentity(ws, userID).then((id) => id?.ed25519Public ?? null);
      held.set(userID, pending);
    }
    const key = await pending.catch(() => null);
    if (!key) held.delete(userID); // a person without an identity can publish one later
    return key;
  };
}
