// Pure reducer for the chalk SPA. (state, action) -> state, no
// side effects, no I/O. Side effects (sending WS frames, fetching
// history) live in App.tsx as useEffect hooks driven by state changes.

import type {
  Action,
  AppState,
  ChannelActivity,
  ChannelSummary,
  ChannelUnread,
  Message,
  ReactionSet,
  ThreadInboxRow,
  AdminReportsState,
} from "./types";
// Phase 09d-2b: runtime import for the admin panel's initial state
// (used by the route_to_chat handler to reset the panel cleanly).
// 33-1 adds emptyUnread, the zero value for a channel's unread state.
import { emptyUnread, initialAdminPanelState } from "./types";
import { sameBanner } from "./banner"; // 111-7
// 42-7: dedupe is shared with the panel's grouping so the two agree about what
// counts as the same thread.
import { dedupeThreadRows } from "../chat/threadinbox";
// 62-3: one-line preview rendering for the unified conversation list; pure
// string helper on the buildKey precedent.
import { DELETED_PREVIEW, previewText } from "../chat/zucker";
// 46-2: pure string helper, safe to call from the reducer.
import { buildKey } from "../version";

// bumpActivity advances a channel's newest-message pointer, mirroring
// bumpUnread's monotonic contract: a summary with lower (or no) seq --
// notably a channel_event summary, which carries no activity at all --
// can never move the pointer backwards or wipe a decrypted preview.
// Equal seq keeps whichever side has a preview (the listing re-delivers
// ciphertext for a message this client already decrypted live).
function bumpActivity(
  activity: AppState["activity"],
  channelID: string,
  incoming: ChannelActivity
): AppState["activity"] {
  const cur = activity[channelID];
  if (cur !== undefined) {
    if (incoming.seq < cur.seq) return activity;
    if (incoming.seq === cur.seq) {
      if (incoming.preview === null || incoming.preview === cur.preview) {
        return activity;
      }
      return { ...activity, [channelID]: { ...cur, preview: incoming.preview } };
    }
  }
  if (incoming.seq <= 0) return activity; // no activity to record
  return { ...activity, [channelID]: incoming };
}

// activityFromSummary lifts a ChannelSummary's activity seed (62-3) into a
// ChannelActivity, or null when the summary carries none (empty channel, or
// a channel_event summary built without listing data).
function activityFromSummary(ch: ChannelSummary): ChannelActivity | null {
  if (!ch.lastMsgSeq || ch.lastMsgSeq <= 0) return null;
  return {
    msgID: ch.lastMsgID ?? null,
    ts: ch.lastMsgTS ?? 0,
    seq: ch.lastMsgSeq,
    senderUserID: ch.lastMsgSender ?? null,
    preview: null, // ciphertext rides outside the reducer until decrypted
    deleted: ch.lastMsgDeleted ?? false,
  };
}

// bumpUnread returns the channel's unread state with one field changed,
// keeping the two invariants the sidebar relies on: the cursors only ever
// move forward, and the mention flag cannot outlive the unread dot.
function bumpUnread(
  unread: AppState["unread"],
  channelID: string,
  patch: Partial<ChannelUnread>
): AppState["unread"] {
  const cur = unread[channelID] ?? emptyUnread;
  const next: ChannelUnread = {
    lastSeq: Math.max(cur.lastSeq, patch.lastSeq ?? 0),
    lastReadSeq: Math.max(cur.lastReadSeq, patch.lastReadSeq ?? 0),
    mention: patch.mention ?? cur.mention,
  };
  if (next.lastReadSeq >= next.lastSeq) next.mention = false;
  if (
    next.lastSeq === cur.lastSeq &&
    next.lastReadSeq === cur.lastReadSeq &&
    next.mention === cur.mention &&
    unread[channelID] !== undefined
  ) {
    return unread; // no-op; keep the identity so memoized renders skip
  }
  return { ...unread, [channelID]: next };
}

// 33-4: capture the frozen unread window for the channel being attended to.
//
// Returns a whole map rather than one entry because it also does the
// discarding: a mark for any other channel is stale the moment you leave,
// since entering a channel reads it. Returns {} when there is nothing
// unread, which is what suppresses the divider on a caught-up channel.
function markForChannel(
  unread: AppState["unread"],
  channelID: string | null
): AppState["unreadMarks"] {
  if (!channelID) return {};
  const u = unread[channelID];
  if (!u || u.lastSeq <= u.lastReadSeq) return {};
  return { [channelID]: { afterSeq: u.lastReadSeq, throughSeq: u.lastSeq } };
}

// Phase 26 (governance prereq): placeholder body shown for a deleted message.
// Renderers key off Message.deleted for styling; this covers any path that
// reads the body directly.
const TOMBSTONE_BODY = "[message deleted]";

// Phase 10d/10e: rewrite a thread head's denormalized summary (reply count,
// newest reply seq, and the one-line preview) from the thread's current reply
// list. The head lives in the channel feed while the replies live in
// threadMessages, so any change to a reply has to be pushed back onto the head
// by hand -- there is no join to re-run.
//
// Used both when a reply arrives and when one is edited: an edited newest
// reply must update the preview snippet too, or the feed keeps showing the
// pre-edit text until the next history fetch.
//
// fallbackTail covers the "no replies in the cache yet" case, where the caller
// knows the message it just handled is the newest one.
function withThreadSummary(
  channelList: Message[],
  parentID: string,
  replies: Message[],
  fallbackTail: Message,
): Message[] {
  const tailReply = replies.length > 0 ? replies[replies.length - 1]! : fallbackTail;
  const lastSeq = replies.reduce((max, r) => (r.seq > max ? r.seq : max), 0);
  return channelList.map((x) =>
    x.id === parentID
      ? {
          ...x,
          replyCount: replies.length,
          lastReplySeq: lastSeq,
          lastReplySenderUserID: tailReply.senderUserID || undefined,
          lastReplyBody: tailReply.body || undefined,
        }
      : x,
  );
}

// 162-3: patch the reports slice of the admin panel.
function withReports(state: AppState, patch: Partial<AdminReportsState>): AppState {
  return {
    ...state,
    adminPanel: {
      ...state.adminPanel,
      reports: { ...state.adminPanel.reports, ...patch },
    },
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.kind) {
    case "ws_state":
      return {
        ...state,
        wsState: action.state,
        wsDetail: action.detail ?? state.wsDetail,
        // Drop user on disconnect; re-populated on the next welcome.
        user: action.state === "open" ? state.user : null,
      };

    case "welcome": {
      // 46-2: welcome lands on every reconnect, so it is also where we find
      // out the server came back on a different build than the one that
      // served this tab's bundle.
      const build = buildKey(action.serverVersion, action.serverCommit);
      // `??` and not a truthiness check: a baseline of "" (a server too old
      // to report a build) is a real answer and must stick, so that a later
      // welcome that DOES carry one reads as "the server was updated".
      const baseline = state.serverBuildAtLoad ?? build;
      // Recomputed rather than OR-ed into the previous value, which buys two
      // things for free: a rollback onto the baseline build takes the pill
      // away by itself, and a downgrade to a server that reports nothing
      // ("" -- no evidence either way) leaves no stale pill behind.
      const updateAvailable =
        build !== "" && build !== baseline && build !== state.dismissedBuild;
      return {
        ...state,
        voiceEnabled: action.voiceEnabled, // 30-6
        // 82-6: latch, never relax -- the welcome arrives over the channel the
        // policy defends against, so a later "false" must not reopen the window.
        wrapSigRequired: state.wrapSigRequired || action.wrapSigRequired,
        serverVersion: action.serverVersion ?? "", // 39-1
        serverCommit: action.serverCommit ?? "",
        serverBuildAtLoad: baseline, // 46-2
        updateAvailable,
        serverRestarting: false,
        user: {
          id: action.userID,
          device: action.deviceID,
          handle: action.handle,
        },
        // welcome.channels is just IDs; the full summaries arrive
        // via a separate list_channels round-trip. We pre-seed
        // channelOrder so the sidebar can show a loading state
        // immediately if needed.
      };
    }

    case "server_restarting":
      return state.serverRestarting ? state : { ...state, serverRestarting: true };

    case "update_dismissed":
      return {
        ...state,
        updateAvailable: false,
        dismissedBuild: buildKey(state.serverVersion, state.serverCommit),
      };

    case "channels_loaded": {
      const channels: Record<string, AppState["channels"][string]> = {};
      const order: string[] = [];
      // Sort by created_at descending (newest first).
      const sorted = [...action.channels].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
      );
      // 33-1: rebuild unread from the listing, which is user-scoped and
      // carries cursors advanced on this user's other devices. Both fields
      // are monotonic, so we take the max of listing and cache: the listing
      // supplies reads we missed while offline, the cache supplies messages
      // that arrived in the gap between connecting and this ack. Channels
      // absent from the listing drop out entirely.
      const unread: AppState["unread"] = {};
      // 62-3: activity follows the same rebuild rule as unread -- listing
      // and cache merge monotonically, channels absent from the listing
      // drop out.
      let activity: AppState["activity"] = {};
      for (const ch of sorted) {
        channels[ch.id] = ch;
        order.push(ch.id);
        const cached = state.unread[ch.id];
        unread[ch.id] = {
          lastSeq: Math.max(ch.lastSeq, cached?.lastSeq ?? 0),
          lastReadSeq: Math.max(ch.lastReadSeq, cached?.lastReadSeq ?? 0),
          // Mentions are client-derived and not persisted anywhere, so a
          // reconnect starts from "none known" and the backfill scan in
          // App.tsx re-establishes them.
          mention: false,
        };
        const cachedAct = state.activity[ch.id];
        if (cachedAct !== undefined) activity[ch.id] = cachedAct;
        const seed = activityFromSummary(ch);
        if (seed !== null) activity = bumpActivity(activity, ch.id, seed);
      }
      // Auto-select first channel if none active. Fallback to null
      // if there are no channels.
      const kept = !!(state.activeChannelID && channels[state.activeChannelID]);
      const active = kept ? state.activeChannelID : order[0] ?? null;
      return {
        ...state,
        channels,
        channelOrder: order,
        activeChannelID: active,
        // 130-5: The fallback is a pick of the reducer, not a selection of the user.
        activeChannelAutoPicked: kept ? state.activeChannelAutoPicked : active !== null,
        unread,
        activity,
        // 33-4: the channel active after a (re)connect is auto-selected here
        // rather than through set_active_channel, so capture its unread
        // window on this path too -- otherwise reconnecting into a channel
        // with new messages shows no divider.
        unreadMarks: markForChannel(unread, active),
      };
    }

    case "channel_removed": {
      const cid = action.channelID;
      if (!state.channels[cid]) {
        return state; // not known; idempotent
      }
      // Phase 11c-7: drop the channel from sidebar + state. If it was
      // the active channel, fall back to the next one in order (or null).
      const nextChannels = { ...state.channels };
      delete nextChannels[cid];
      const nextOrder = state.channelOrder.filter((id) => id !== cid);
      const nextMessages = { ...state.messages };
      delete nextMessages[cid];
      const nextUnread = { ...state.unread };
      delete nextUnread[cid];
      const nextActivity = { ...state.activity };
      delete nextActivity[cid];
      const nextActive =
        state.activeChannelID === cid
          ? (nextOrder.length > 0 ? nextOrder[0] : null)
          : state.activeChannelID;
      return {
        ...state,
        channels: nextChannels,
        channelOrder: nextOrder,
        messages: nextMessages,
        unread: nextUnread,
        activity: nextActivity,
        activeChannelID: nextActive,
        // 130-5: A fallback to the next channel is a pick, not a selection.
        activeChannelAutoPicked:
          state.activeChannelID === cid ? nextActive !== null : state.activeChannelAutoPicked,
      };
    }
    case "avatars_loaded": {
      // 112-3: the listing is the channel's whole truth, so it replaces
      // rather than merges -- a picture removed while this tab was away is
      // absent from the answer and must end up absent here.
      const next: Record<string, string> = {};
      for (const a of action.avatars) {
        if (a.attachmentID) next[a.userID] = a.attachmentID;
      }
      return { ...state, avatars: { ...state.avatars, [action.channelID]: next } };
    }

    case "avatar_updated": {
      const cur = state.avatars[action.channelID] ?? {};
      if ((cur[action.userID] ?? "") === action.attachmentID) return state;
      const next = { ...cur };
      if (action.attachmentID) next[action.userID] = action.attachmentID;
      else delete next[action.userID];
      return { ...state, avatars: { ...state.avatars, [action.channelID]: next } };
    }

    case "channel_updated": {
      // 106-2: adopt the new names in place. Unknown channel: nothing to
      // rename (the row arrives with its names on the next listing anyway).
      // Same names: same state, so the ack and the push both being folded
      // costs no render.
      // 111-1: the banner rides the same update, and is compared the same
      // way -- a cleared banner is "" on both sides, never undefined.
      const ch = state.channels[action.channelID];
      if (!ch) return state;
      if (
        ch.name === action.name &&
        (ch.shortName ?? "") === action.shortName &&
        sameBanner(ch.banner ?? null, action.banner ?? null)
      ) {
        return state;
      }
      return {
        ...state,
        channels: {
          ...state.channels,
          [action.channelID]: {
            ...ch,
            name: action.name,
            shortName: action.shortName,
            banner: action.banner ?? null,
          },
        },
      };
    }

    case "channel_key_version_updated": {
      // Phase 25: a rotation advanced the channel's current key version. Update
      // it (monotonic; ignore a stale lower value). A completed rotation also
      // clears rotation_pending (the removal's revocation is now in force).
      const ch = state.channels[action.channelID];
      if (!ch || action.currentKeyVersion <= ch.currentKeyVersion) return state;
      return {
        ...state,
        channels: {
          ...state.channels,
          [action.channelID]: {
            ...ch,
            currentKeyVersion: action.currentKeyVersion,
            rotationPending: false,
          },
        },
      };
    }

    case "channel_rotation_pending_set": {
      // Member removal: the server flagged (or cleared) that this channel needs
      // a key rotation. Surfaced in the members panel; the owner's client acts.
      const ch = state.channels[action.channelID];
      if (!ch || ch.rotationPending === action.pending) return state;
      return {
        ...state,
        channels: {
          ...state.channels,
          [action.channelID]: { ...ch, rotationPending: action.pending },
        },
      };
    }

    // 161-3: adopt the new owner. The state does not change if the channel is
    // unknown, if createdBy is empty, or if the owner is the same.
    case "channel_owner_set": {
      const ch = state.channels[action.channelID];
      if (!ch || !action.createdBy || ch.createdBy === action.createdBy) return state;
      return {
        ...state,
        channels: {
          ...state.channels,
          [action.channelID]: { ...ch, createdBy: action.createdBy },
        },
      };
    }

    case "channel_added": {
      const ch = action.channel;
      if (state.channels[ch.id]) {
        return state; // already known; idempotent
      }
      // Phase 9.6b: when a DM-create is in flight and this is the
      // matching DM, auto-activate it (overriding the usual "leave
      // active alone" behavior). memberIDs is a small array for
      // DMs (always 2 entries), so includes() is cheap.
      const pending = state.dmPendingForUserID;
      const isMatchingDM =
        pending !== null &&
        ch.isDM &&
        ch.memberIDs.includes(pending);
      // Pick the next active channel:
      //   - If a DM-create is pending and this is it: activate.
      //   - Else if nothing was active: activate this one.
      //   - Otherwise keep current selection (don't yank the user).
      const nextActive = isMatchingDM
        ? ch.id
        : state.activeChannelID ?? ch.id;
      // Insert at the top of the order (newest).
      // 62-3: seed activity from the summary when it carries any (a
      // channel_event summary usually doesn't -- monotonic no-op then).
      const seed = activityFromSummary(ch);
      return {
        ...state,
        channels: { ...state.channels, [ch.id]: ch },
        channelOrder: [ch.id, ...state.channelOrder],
        activeChannelID: nextActive,
        // 130-5: A pending DM is a selection. A channel added while nothing is
        // active is a pick.
        activeChannelAutoPicked: isMatchingDM
          ? false
          : state.activeChannelID === null
            ? true
            : state.activeChannelAutoPicked,
        dmPendingForUserID: isMatchingDM ? null : state.dmPendingForUserID,
        unread: bumpUnread(state.unread, ch.id, {
          lastSeq: ch.lastSeq,
          lastReadSeq: ch.lastReadSeq,
        }),
        activity:
          seed !== null
            ? bumpActivity(state.activity, ch.id, seed)
            : state.activity,
      };
    }

    case "channel_member_added": {
      // Phase 11c-2 PR 4: optimistic update after MLS add_to_channel
      // succeeds. Idempotent: re-adding an existing member is a no-op.
      const ch = state.channels[action.channelID];
      if (!ch) return state;
      if (ch.memberIDs.includes(action.userID)) return state;
      const nextCh = {
        ...ch,
        memberIDs: [...ch.memberIDs, action.userID],
        members: [...ch.members, { userID: action.userID, handle: action.handle }],
      };
      // 82-8: record the join so the channel can SAY it happened. Roster
      // growth is how a server that can assert membership gets a key holder to
      // hand it the channel key; the least the client can do is not hide it.
      const priorJoins = state.recentJoins[action.channelID] ?? [];
      return {
        ...state,
        recentJoins: {
          ...state.recentJoins,
          [action.channelID]: [...priorJoins, { userID: action.userID, handle: action.handle }],
        },
        channels: { ...state.channels, [action.channelID]: nextCh },
      };
    }

    // 83-7: observed roster notices replace wholesale (the observer returns
    // the full undismissed set) and clear on dismissal.
    case "roster_notices_set": {
      const cur = state.rosterNotices[action.channelID] ?? [];
      if (action.notices.length === 0 && cur.length === 0) return state;
      return {
        ...state,
        rosterNotices: { ...state.rosterNotices, [action.channelID]: action.notices },
      };
    }
    case "roster_notices_dismissed": {
      if (!state.rosterNotices[action.channelID]?.length) return state;
      const next = { ...state.rosterNotices };
      delete next[action.channelID];
      return { ...state, rosterNotices: next };
    }

    // 82-8: the user has seen who joined; drop the notice for that channel.
    case "joins_dismissed": {
      if (!state.recentJoins[action.channelID]) return state;
      const next = { ...state.recentJoins };
      delete next[action.channelID];
      return { ...state, recentJoins: next };
    }

    case "channel_member_removed": {
      // Phase 11c-2 PR 4: optimistic update after MLS remove_from_channel
      // succeeds. Idempotent: removing a non-member is a no-op. If the
      // caller removed themselves, also drops the channel from the
      // local view -- the user is no longer a member.
      const ch = state.channels[action.channelID];
      if (!ch) return state;
      if (!ch.memberIDs.includes(action.userID)) return state;
      // Self-removal: drop the channel from local state entirely.
      // (Server's channel_members table no longer includes us; the
      // next reconnect would have done this anyway.)
      if (action.userID === state.user?.id) {
        const { [action.channelID]: _dropped, ...remaining } = state.channels;
        return {
          ...state,
          channels: remaining,
          channelOrder: state.channelOrder.filter((id) => id !== action.channelID),
          activeChannelID:
            state.activeChannelID === action.channelID ? null : state.activeChannelID,
        };
      }
      // Removing someone else: just update the channel's members.
      const nextCh = {
        ...ch,
        memberIDs: ch.memberIDs.filter((id) => id !== action.userID),
        members: ch.members.filter((m) => m.userID !== action.userID),
      };
      return {
        ...state,
        channels: { ...state.channels, [action.channelID]: nextCh },
      };
    }

    // ---- Phase 30 (30-4): voice room occupancy -------------------------
    //
    // The roster is upsert-by-(userID,deviceID). "joined" pushes carry no
    // media flags, so a new entry starts with defaults; the participant's
    // first voice_state push (or a roster refresh) fills them in.
    case "voice_roster_set": {
      return {
        ...state,
        voiceRosters: { ...state.voiceRosters, [action.channelID]: action.roster },
      };
    }

    case "voice_participant_joined": {
      const cur = state.voiceRosters[action.channelID] ?? [];
      if (cur.some((p) => p.userID === action.userID && p.deviceID === action.deviceID)) {
        return state;
      }
      const next = [
        ...cur,
        {
          userID: action.userID,
          deviceID: action.deviceID,
          muted: false,
          videoOn: false,
          screenOn: false,
          deafened: false,
        },
      ];
      return {
        ...state,
        voiceRosters: { ...state.voiceRosters, [action.channelID]: next },
      };
    }

    case "voice_participant_left": {
      const cur = state.voiceRosters[action.channelID];
      if (!cur) return state;
      const next = cur.filter(
        (p) => !(p.userID === action.userID && p.deviceID === action.deviceID),
      );
      if (next.length === cur.length) return state;
      return {
        ...state,
        voiceRosters: { ...state.voiceRosters, [action.channelID]: next },
      };
    }

    case "voice_participant_state": {
      const cur = state.voiceRosters[action.channelID] ?? [];
      const idx = cur.findIndex(
        (p) =>
          p.userID === action.participant.userID &&
          p.deviceID === action.participant.deviceID,
      );
      // A state push for an unknown participant means we missed the joined
      // push (reconnect gap) -- upsert rather than drop it.
      const next = idx >= 0 ? cur.slice() : [...cur, action.participant];
      if (idx >= 0) next[idx] = action.participant;
      return {
        ...state,
        voiceRosters: { ...state.voiceRosters, [action.channelID]: next },
      };
    }

    // 45-1: the room emptied, so the server destroyed this voice channel's
    // scratchpad. Everything derived from those messages -- threads, their
    // read cursors, reactions, the unread window, the inbox rows -- has to go
    // with them, or the UI keeps rendering rows whose bodies no longer exist
    // anywhere. historyLoaded stays true: the feed is empty, not unfetched.
    case "voice_purged": {
      const cid = action.channelID;
      const gone = state.messages[cid] ?? [];
      const threadIDs = new Set<string>();
      const messageIDs = new Set<string>();
      for (const m of gone) {
        messageIDs.add(m.id);
        if (m.threadID) threadIDs.add(m.threadID);
      }
      // A thread's replies live under its head's id, and the head is one of
      // the messages above -- so its own id is a thread key too.
      for (const m of gone) threadIDs.add(m.id);
      for (const tid of threadIDs) {
        for (const r of state.threadMessages[tid] ?? []) messageIDs.add(r.id);
      }

      const nextThreadMessages = { ...state.threadMessages };
      const nextThreadLoaded = { ...state.threadLoaded };
      const nextThreadSeen = { ...state.threadSeen };
      const nextThreadMentions = { ...state.threadMentions };
      for (const tid of threadIDs) {
        delete nextThreadMessages[tid];
        delete nextThreadLoaded[tid];
        delete nextThreadSeen[tid];
        delete nextThreadMentions[tid];
      }
      const nextReactions = { ...state.reactions };
      for (const mid of messageIDs) delete nextReactions[mid];
      const nextUnread = { ...state.unread };
      delete nextUnread[cid];
      const nextMarks = { ...state.unreadMarks };
      delete nextMarks[cid];
      // 62-3: the purge hard-deleted the scratchpad's messages, and the
      // server-side FK cascade dropped the channel's activity row with
      // them (0049). Mirror it: the room went quiet.
      const nextActivity = { ...state.activity };
      delete nextActivity[cid];

      return {
        ...state,
        activity: nextActivity,
        messages: { ...state.messages, [cid]: [] },
        threadMessages: nextThreadMessages,
        threadLoaded: nextThreadLoaded,
        threadSeen: nextThreadSeen,
        threadMentions: nextThreadMentions,
        reactions: nextReactions,
        unread: nextUnread,
        unreadMarks: nextMarks,
        openThread:
          state.openThread?.channelID === cid ? null : state.openThread,
        threadInboxActive: state.threadInboxActive.filter((r) => r.channelID !== cid),
        threadInboxAgedUnread: state.threadInboxAgedUnread.filter(
          (r) => r.channelID !== cid,
        ),
      };
    }

    // ---- gov-2: governance ---------------------------------------------
    case "governance_mode_changed": {
      const ch = state.channels[action.channelID];
      if (!ch) return state;
      return {
        ...state,
        channels: {
          ...state.channels,
          [action.channelID]: { ...ch, governanceMode: action.mode },
        },
      };
    }

    case "proposals_loaded": {
      return {
        ...state,
        proposals: { ...state.proposals, [action.channelID]: action.proposals },
      };
    }

    // opened / updated / resolved all upsert the proposal's latest state by id;
    // the panel filters open vs resolved by status.
    case "proposal_opened":
    case "proposal_updated":
    case "proposal_resolved": {
      const list = state.proposals[action.channelID] ?? [];
      const exists = list.some((p) => p.id === action.proposal.id);
      const next = exists
        ? list.map((p) => (p.id === action.proposal.id ? action.proposal : p))
        : [action.proposal, ...list];
      return {
        ...state,
        proposals: { ...state.proposals, [action.channelID]: next },
      };
    }

    case "restore_place": {
      // 143-2: the target must exist, and a selection of the user wins. The
      // pick stays automatic, so a restore never joins a call.
      const ch = state.channels[action.channelID];
      if (!ch || ch.channelType === "voice") return state;
      if (!state.activeChannelAutoPicked) return state;
      return {
        ...state,
        activeChannelID: action.channelID,
        openThread: null,
        // 53-1: every session starts parked, so a restore must unpark.
        parked: false,
        parkedReturn: null,
        unreadMarks: markForChannel(state.unread, action.channelID),
      };
    }

    case "set_active_channel":
      // No-op if same. Switching to a channel triggers fetch_history
      // via a useEffect in App.tsx; reducer stays pure.
      // 53-1: unless we are parked -- then clicking the channel you were
      // already in is how you come back to it, and returning `state` would
      // leave the parking lot on screen with no way out but a second click.
      if (action.channelID === state.activeChannelID && !state.parked) {
        // 130-5: A click on the channel that the reducer picked is a selection.
        // The click joins its call like any other click.
        return state.activeChannelAutoPicked ? { ...state, activeChannelAutoPicked: false } : state;
      }
      // 33-4: freeze the unread window BEFORE the mark_read effect fires,
      // which it will as soon as this render commits.
      return {
        ...state,
        activeChannelID: action.channelID,
        activeChannelAutoPicked: false, // 130-5: selection
        openThread: null,
        parked: false,
        // 53-4: you navigated, so the screen parking remembered is not where
        // you are any more. Dropping it here is what keeps a later F9 from
        // restoring a thread belonging to the channel you just left.
        parkedReturn: null,
        unreadMarks: markForChannel(state.unread, action.channelID),
      };

    // 53-1: parking closes the thread panel with the same argument the pane
    // itself is closed with -- it renders messages, so it cannot survive. The
    // side panel goes for the same reason: search, the thread inbox and
    // notifications all put message text on screen, and parking around them
    // would hide the conversation while leaving quotes of it in view.
    case "set_parked":
      if (state.parked === action.parked) return state;
      return {
        ...state,
        parked: action.parked,
        openThread: action.parked ? null : state.openThread,
        openPanel: action.parked ? null : state.openPanel,
        // 53-4: parking is the only thing that records a way back, and only
        // "unpark" spends it. Every other exit from the lot -- Zuckermode's
        // back button, a channel click -- clears it on the way out.
        parkedReturn: action.parked
          ? { openThread: state.openThread, openPanel: state.openPanel }
          : null,
      };

    // 53-4: the way back off the parking lot. The channel was never let go of,
    // so this is the thread and the side panel returning to it -- and the
    // unread window re-frozen first, for the same reason coming back to a
    // hidden tab re-freezes it (33-4): parked meant nothing was being read, and
    // the mark_read effect fires as soon as this render commits.
    case "unpark": {
      if (!state.parked) return state;
      const back = state.parkedReturn;
      // A thread whose channel went away while you were parked has nothing to
      // render; the panel names are inert, so they need no such check.
      const openThread =
        back?.openThread && state.channels[back.openThread.channelID]
          ? back.openThread
          : null;
      return {
        ...state,
        parked: false,
        openThread,
        openPanel: back?.openPanel ?? null,
        parkedReturn: null,
        unreadMarks: markForChannel(state.unread, state.activeChannelID),
      };
    }

    case "unread_mark_refresh":
      return {
        ...state,
        unreadMarks: markForChannel(state.unread, action.channelID),
      };

    case "send_ack": {
      // Deterministic retirement of the optimistic row.
      //
      // Why this exists: chalkd echo-suppresses the sender's own connection,
      // so the sender normally never receives the live push of its own
      // message -- meaning the clientMsgID reconciliation in case "message"
      // below never fires for it. Meanwhile the Phase 23g key-ready backstop
      // re-fetches history on every channel switch, and history payloads
      // carry no client_msg_id, so the server row lands via history_loaded
      // and merges by id ALONGSIDE the still-present optimistic row. That is
      // the duplicate: one row with a "local-" id, one with the server id.
      //
      // The ack closes it: the server tells the sender the persisted identity
      // of its message, so the optimistic row can be retired regardless of
      // which path (if any) later delivers the server copy.
      //
      // Both arrival orders must work:
      //   ack first -> upgrade the optimistic row in place to the server id.
      //   row first -> the server row is already present; drop the optimistic.
      const reconcile = (list: Message[] | undefined): Message[] | null => {
        if (!list || list.length === 0) return null;
        const optIdx = list.findIndex((x) => x.clientMsgID === action.clientMsgID);
        if (optIdx === -1) return null;
        const serverRowElsewhere = list.some(
          (x, i) => i !== optIdx && x.id === action.id,
        );
        const next = serverRowElsewhere
          ? list.filter((_, i) => i !== optIdx)
          : list.map((x, i) =>
              i === optIdx
                ? { ...x, id: action.id, seq: action.seq, ts: action.ts }
                : x,
            );
        return next.sort((a, b) => a.seq - b.seq);
      };

      let next = state;
      const nextChannel = reconcile(state.messages[action.channelID]);
      if (nextChannel) {
        next = {
          ...next,
          messages: { ...next.messages, [action.channelID]: nextChannel },
        };
        // 62-8: the optimistic row's seq was a guess (highest LOADED seq + 1),
        // and a guess made before this channel's history landed lands below the
        // real one -- which is exactly when bumpActivity refuses it and the
        // conversation list keeps previewing the message before yours. This ack
        // carries the seq the server actually assigned; the body is already
        // decrypted on this device, and no echo is coming to correct it later.
        const sent = nextChannel.find((x) => x.id === action.id);
        if (sent) {
          next = {
            ...next,
            activity: bumpActivity(next.activity, action.channelID, {
              msgID: action.id,
              ts: action.ts.getTime(),
              seq: action.seq,
              senderUserID: sent.senderUserID || null,
              preview: previewText(sent.body),
              deleted: false,
            }),
          };
        }
      }
      // A reply's optimistic row is cached in its thread list too; reconcile
      // there as well so an open thread panel doesn't keep the stale copy.
      for (const tid of Object.keys(state.threadMessages)) {
        const nextReplies = reconcile(state.threadMessages[tid]);
        if (nextReplies) {
          next = {
            ...next,
            threadMessages: { ...next.threadMessages, [tid]: nextReplies },
          };
        }
      }
      return next;
    }

    case "message": {
      const m = action.message;
      const existing = state.messages[m.channelID] ?? [];
      // 33-1: every arriving message raises the channel's high-water seq,
      // which is what makes the unread dot appear. A message you sent
      // yourself raises the read cursor with it -- the server does the same
      // inside the send transaction, so the two agree after a reconnect.
      const isOwn = state.user !== null && m.senderUserID === state.user.id;
      const nextUnread = bumpUnread(state.unread, m.channelID, {
        lastSeq: m.seq,
        lastReadSeq: isOwn ? m.seq : 0,
      });
      // 62-3: a live message is its channel's newest activity, and its body
      // is already decrypted at dispatch time -- the preview is free here.
      const nextActivity = bumpActivity(state.activity, m.channelID, {
        msgID: m.id,
        ts: m.ts.getTime(),
        seq: m.seq,
        senderUserID: m.senderUserID ?? null,
        preview: m.deleted ? DELETED_PREVIEW : previewText(m.body),
        deleted: m.deleted ?? false,
      });
      // Idempotency-key reconciliation (fixes double-echo on reconnect).
      // If this incoming message carries a clientMsgID that matches an
      // existing OPTIMISTIC row (one we appended locally on send), replace
      // that row in place -- adopting the server's id/seq/ts/body -- instead
      // of appending a second copy. Without this, the optimistic row (local
      // UUID) and the server echo (server UUID) have different ids, so the
      // id-dedup below misses and the message renders twice. The echo only
      // reaches the sender when per-conn echo-suppression misses (e.g. the
      // send conn dropped and a new one reconnected), which is exactly the
      // "appears after a while / channel switch, gone on refresh" symptom.
      if (m.clientMsgID) {
        const optIdx = existing.findIndex(
          (x) => x.clientMsgID === m.clientMsgID,
        );
        if (optIdx !== -1) {
          // Replace in place; keep decrypted body from whichever is present
          // (the incoming push body wins -- it's the canonical server row).
          const replaced = existing.slice();
          replaced[optIdx] = { ...existing[optIdx], ...m };
          const merged = replaced.sort((a, b) => a.seq - b.seq);
          return {
            ...state,
            messages: { ...state.messages, [m.channelID]: merged },
            unread: nextUnread,
            activity: nextActivity,
          };
        }
      }
      // Insert in seq order. Most incoming live messages append (highest
      // seq), but historical pushes via cross-instance latency could
      // arrive out of order. Defensively sort.
      //
      // Dedup by id in case the message also arrived via fetch_history
      // and as a live push.
      if (existing.some((x) => x.id === m.id)) {
        // 62-8: the message itself is a no-op, but the channel's newest-message
        // pointer can still be behind it -- a push that lost the race with the
        // history fetch used to be dropped here, leaving the conversation list
        // previewing the message before it until the next reconnect. Both bumps
        // are monotonic, so applying them here can only move the pointer
        // forward.
        if (nextUnread === state.unread && nextActivity === state.activity) {
          return state;
        }
        return { ...state, unread: nextUnread, activity: nextActivity };
      }
      const merged = [...existing, m].sort((a, b) => a.seq - b.seq);
      // ---- channel cache (Phase 10d) ----
      // Bind nextMessages so the live-bump branch below can reference
      // (and rewrite) it without re-deriving the channel list. If
      // there's no parentID, this is the value used in the return.
      const nextMessages = { ...state.messages, [m.channelID]: merged };
      // ---- thread routing (Phase 10c) ----
      // If this message is a reply (parentID set), also append to
      // the thread's reply list. Dedup by id (optimistic-then-real,
      // or push-then-history overlap). Replies for threads we
      // haven't opened yet are still cached -- when the user opens
      // the thread the panel reads from this same record.
      let nextThreadMessages = state.threadMessages;
      if (m.parentID) {
        const tid = m.threadID ?? m.parentID;
        const existingReplies = state.threadMessages[tid] ?? [];
        const without = existingReplies.filter((x) => x.id !== m.id);
        const nextReplies = [...without, m].sort((a, b) => a.seq - b.seq);
        nextThreadMessages = {
          ...state.threadMessages,
          [tid]: nextReplies,
        };
      }

      // ---- live reply-count bump (Phase 10d) ----
      // When a reply arrives, find its parent in the channel cache
      // and bump its replyCount + lastReplySeq so the main feed's
      // "↳ N replies" indicator updates live. The dedup uses the
      // reply's id, so push-then-history won't double-count: if the
      // same reply is dispatched twice (optimistic + server echo, or
      // push + history overlap), this branch runs twice but the
      // earlier branch above is idempotent on the threadMessages
      // map, and we recompute replyCount/lastReplySeq from that.
      let liveBumpMessages = nextMessages;
      if (m.parentID) {
        const parentChannel = m.channelID;
        const parentID = m.parentID;
        const channelList = nextMessages[parentChannel];
        if (channelList) {
          // Phase 10e: the preview snippet is taken from the highest-seq reply
          // in the (post-merge) list rather than from this arrival, so an
          // out-of-order push can't overwrite a newer reply's preview.
          const tid = m.threadID ?? m.parentID;
          const updatedReplies = nextThreadMessages[tid] ?? [];
          liveBumpMessages = {
            ...nextMessages,
            [parentChannel]: withThreadSummary(channelList, parentID, updatedReplies, m),
          };
        }
      }

      // 42-7: keep the thread inbox current for threads it already holds.
      //
      // A reply to a thread we have NO row for deliberately inserts nothing: the
      // client cannot know `involved` for it, and guessing would either invent
      // false urgency or hide a real one. It flags the inbox stale instead and
      // App.tsx debounces a refetch, which is the only place that answer exists.
      let inboxActive = state.threadInboxActive;
      let inboxAged = state.threadInboxAgedUnread;
      let inboxStale = state.threadInboxStale;
      if (m.parentID) {
        const tid = m.threadID ?? m.parentID;
        let matched = false;
        const bump = (rows: ThreadInboxRow[]): ThreadInboxRow[] => {
          const i = rows.findIndex((r) => r.threadID === tid);
          if (i === -1) return rows;
          matched = true;
          const r = rows[i];
          // An out-of-order push must not rewind the newest-reply pointers.
          if (m.seq <= r.lastReplySeq) return rows;
          const updated: ThreadInboxRow = {
            ...r,
            lastReplySeq: m.seq,
            lastReplyTS: m.ts,
            lastReplySenderUserID: m.senderUserID || undefined,
            lastReplyBody: m.body,
            lastReplyKeyVersion: m.keyVersion,
            lastReplyDeleted: undefined,
            replyCount: r.replyCount + 1,
          };
          // Move to the front: the list is ordered newest-reply-first, and this
          // reply is now the newest in it.
          return [updated, ...rows.slice(0, i), ...rows.slice(i + 1)];
        };
        inboxActive = bump(state.threadInboxActive);
        inboxAged = bump(state.threadInboxAgedUnread);
        if (!matched && state.threadInboxLoaded) inboxStale = true;
      }

      return {
        ...state,
        messages: liveBumpMessages,
        threadMessages: nextThreadMessages,
        unread: nextUnread,
        activity: nextActivity,
        threadInboxActive: inboxActive,
        threadInboxAgedUnread: inboxAged,
        threadInboxStale: inboxStale,
      };
    }

    // 62-7: the warm loop decrypted a listing preview. Applied only while
    // the pointer still matches the ciphertext's seq -- a live message may
    // have superseded it mid-decrypt, and its (newer) preview must win.
    case "channel_preview": {
      const cur = state.activity[action.channelID];
      if (cur === undefined || cur.seq !== action.seq || cur.deleted) {
        return state;
      }
      if (cur.preview === action.preview) return state;
      return {
        ...state,
        activity: {
          ...state.activity,
          [action.channelID]: { ...cur, preview: action.preview },
        },
      };
    }

    // 33-1: the server-synced cursor moved -- either our own mark_read was
    // acked, or another of this user's devices read the channel.
    case "read_state":
      return {
        ...state,
        unread: bumpUnread(state.unread, action.channelID, {
          lastReadSeq: action.lastReadSeq,
        }),
      };

    // 33-3: this client decrypted a message naming the user. Ignored once
    // the channel is caught up, so a late scan result can't resurrect a
    // mention the user has already read past.
    case "mention_set":
      return {
        ...state,
        unread: bumpUnread(state.unread, action.channelID, { mention: true }),
      };

    case "message_deleted": {
      // Tombstone the message in place: keep it in the feed (so seq order and
      // any thread hanging off it survive) but mark it deleted and replace the
      // body with a placeholder. Applies to both the channel feed and the
      // thread cache (a deleted reply tombstones inside its thread too).
      const tombstone = (m: Message): Message =>
        m.id === action.messageID
          ? {
              ...m,
              deleted: true,
              deletedBy: action.deletedBy,
              deletedAt: action.deletedAt,
              body: TOMBSTONE_BODY,
              keyVersion: undefined,
            }
          : m;

      const chanList = state.messages[action.channelID];
      const nextMessages = chanList
        ? { ...state.messages, [action.channelID]: chanList.map(tombstone) }
        : state.messages;

      // Thread cache: the deleted message might be a reply living under some
      // thread id. We don't know which without scanning, so map every thread
      // list (cheap: these are small per-thread arrays). Only the matching id
      // changes; others return the same reference.
      let nextThreadMessages = state.threadMessages;
      let threadChanged = false;
      const rewritten: Record<string, Message[]> = {};
      for (const [tid, list] of Object.entries(state.threadMessages)) {
        if (list.some((m) => m.id === action.messageID)) {
          rewritten[tid] = list.map(tombstone);
          threadChanged = true;
        }
      }
      if (threadChanged) {
        nextThreadMessages = { ...state.threadMessages, ...rewritten };
      }

      // 37-5: reactions go with the body. The server scrubs them in the same
      // transaction as the tombstone, so keeping them client-side would show
      // a reaction bar the server no longer has anything behind.
      let nextReactions = state.reactions;
      if (state.reactions[action.messageID]) {
        const { [action.messageID]: _drop, ...rest } = state.reactions;
        nextReactions = rest;
      }

      // 62-3: deleting the channel's newest message tombstones its preview.
      // Checked against the activity pointer, not the message cache -- the
      // channel may never have been opened here.
      const actCur = state.activity[action.channelID];
      const nextActivity =
        actCur !== undefined && actCur.msgID === action.messageID && !actCur.deleted
          ? {
              ...state.activity,
              [action.channelID]: { ...actCur, deleted: true, preview: DELETED_PREVIEW },
            }
          : state.activity;

      if (
        nextMessages === state.messages &&
        !threadChanged &&
        nextReactions === state.reactions &&
        nextActivity === state.activity
      ) {
        return state;
      }
      return {
        ...state,
        messages: nextMessages,
        threadMessages: nextThreadMessages,
        reactions: nextReactions,
        activity: nextActivity,
      };
    }

    case "message_edited": {
      // Swap the body in place. seq and ts are untouched by an edit, so the
      // message keeps its position -- no re-sort, no unread bump, no
      // divider movement. A tombstoned row is left alone: a delete that
      // raced the edit wins, and the server drops the push in that case
      // anyway, so this is belt-and-braces for a stale in-flight frame.
      const applyEdit = (m: Message): Message =>
        m.id === action.messageID && !m.deleted
          ? {
              ...m,
              body: action.body,
              keyVersion: action.keyVersion,
              editedAt: action.editedAt,
              // 83-3: a signed edit carries its verdict + chain state; a
              // legacy edit carries none and honestly downgrades to
              // unsigned (the displayed body no longer carries any
              // signature). The sig* triple stays either way: it
              // identifies the message.
              verify: action.verify ?? "unsigned",
              editHeadHash: action.editHeadHash ?? m.editHeadHash,
              editPrevRevHash: action.editPrevRevHash ?? m.editPrevRevHash,
              editAncestry: action.editAncestry ?? (action.verify ? m.editAncestry : undefined),
            }
          : m;

      // Probe before mapping so a push for a message this client doesn't hold
      // (another channel's, or one scrolled out of the loaded window) returns
      // the same references and re-renders nothing.
      const chanList = state.messages[action.channelID];
      const chanHit = chanList?.some((m) => m.id === action.messageID && !m.deleted) ?? false;
      let nextMessages = chanHit
        ? { ...state.messages, [action.channelID]: chanList!.map(applyEdit) }
        : state.messages;

      // Same scan as the tombstone case: we don't know which thread holds
      // the message without looking, and per-thread lists are small.
      let nextThreadMessages = state.threadMessages;
      let editedThreadID: string | null = null;
      const rewritten: Record<string, Message[]> = {};
      for (const [tid, list] of Object.entries(state.threadMessages)) {
        if (list.some((m) => m.id === action.messageID && !m.deleted)) {
          rewritten[tid] = list.map(applyEdit);
          editedThreadID = tid;
        }
      }
      if (editedThreadID) {
        nextThreadMessages = { ...state.threadMessages, ...rewritten };
      }

      // If the edited message is a thread reply, the head's cached preview
      // may now be showing pre-edit text. Recompute it from the rewritten
      // reply list; withThreadSummary is a no-op when the edited reply isn't
      // the newest one.
      if (editedThreadID) {
        const headList = nextMessages[action.channelID];
        const replies = nextThreadMessages[editedThreadID] ?? [];
        const tail = replies[replies.length - 1];
        if (headList && tail) {
          nextMessages = {
            ...nextMessages,
            [action.channelID]: withThreadSummary(headList, editedThreadID, replies, tail),
          };
        }
      }

      // 62-3: an edit of the channel's newest message re-renders its
      // preview in place (seq/ts untouched, so no re-sort). Same
      // pointer-not-cache check as the tombstone case; a tombstoned
      // pointer is left alone -- the delete won.
      const editActCur = state.activity[action.channelID];
      const nextActivity =
        editActCur !== undefined &&
        editActCur.msgID === action.messageID &&
        !editActCur.deleted
          ? {
              ...state.activity,
              [action.channelID]: { ...editActCur, preview: previewText(action.body) },
            }
          : state.activity;

      if (
        nextMessages === state.messages &&
        !editedThreadID &&
        nextActivity === state.activity
      ) {
        return state;
      }
      return {
        ...state,
        messages: nextMessages,
        threadMessages: nextThreadMessages,
        activity: nextActivity,
      };
    }

    // 83-3: the async revision-chain walk finished. Upgrade (or honestly
    // refuse to upgrade) the row's ancestry, and -- when the chain verified
    // back to the original -- anchor sigObjectHash to the recovered original
    // hash so replies bind to the message, not to its latest edit.
    case "edit_ancestry": {
      const applyAncestry = (m: Message): Message =>
        m.id === action.messageID
          ? {
              ...m,
              editAncestry: action.ancestry,
              sigObjectHash:
                action.ancestry === "verified" && action.originalHashHex
                  ? action.originalHashHex
                  : m.sigObjectHash,
            }
          : m;
      const list = state.messages[action.channelID];
      let nextMessages = state.messages;
      if (list?.some((m) => m.id === action.messageID)) {
        nextMessages = { ...state.messages, [action.channelID]: list.map(applyAncestry) };
      }
      let nextThreadMessages = state.threadMessages;
      const rewritten: Record<string, Message[]> = {};
      let hit = false;
      for (const [tid, tlist] of Object.entries(state.threadMessages)) {
        if (tlist.some((m) => m.id === action.messageID)) {
          rewritten[tid] = tlist.map(applyAncestry);
          hit = true;
        }
      }
      if (hit) nextThreadMessages = { ...state.threadMessages, ...rewritten };
      if (nextMessages === state.messages && !hit) return state;
      return { ...state, messages: nextMessages, threadMessages: nextThreadMessages };
    }

    case "reaction_set": {
      const existing = state.reactions[action.messageID] ?? [];
      const without = existing.filter((r) => r.userID !== action.userID);
      // An empty set is stored as ABSENCE, mirroring the server (which deletes
      // the row rather than keeping a sealed empty array). That keeps "did
      // anyone react" a length check at every layer.
      const mine: ReactionSet = { userID: action.userID, emoji: action.emoji };
      if (action.setHashHex) mine.setHashHex = action.setHashHex; // 83-3: signed sets only
      const next = action.emoji.length > 0 ? [...without, mine] : without;

      if (next.length === 0) {
        if (existing.length === 0) return state; // nothing was there either
        const { [action.messageID]: _drop, ...rest } = state.reactions;
        return { ...state, reactions: rest };
      }
      return {
        ...state,
        reactions: { ...state.reactions, [action.messageID]: next },
      };
    }

    case "reactions_merged": {
      const ids = Object.keys(action.byMessageID);
      if (ids.length === 0) return state;
      const nextReactions = { ...state.reactions };
      for (const id of ids) {
        const sets = action.byMessageID[id]!;
        if (sets.length > 0) nextReactions[id] = sets;
        else delete nextReactions[id];
      }
      return { ...state, reactions: nextReactions };
    }

    case "history_loaded": {
      // history_loaded carries messages in descending seq order from
      // the server. Merge with any existing (live-pushed) messages,
      // dedup by id, sort ascending.
      const existing = state.messages[action.channelID] ?? [];
      const byID = new Map<string, Message>();
      for (const m of existing) byID.set(m.id, m);
      for (const m of action.messages) byID.set(m.id, m);
      const merged = Array.from(byID.values()).sort((a, b) => a.seq - b.seq);

      // 42-3: hydrate thread cursors from the rows themselves. The server
      // resolved each head's cursor for THIS user, so read state now follows
      // them across devices -- this replaced the localStorage threadSeen blob.
      //
      // Bounded by the page (50 rows), not by every thread the user has ever
      // touched, which is what made a bulk sync unnecessary. Max, never
      // assignment: a local bump from open_thread may already be ahead of what
      // the server knew when it built this page.
      let threadSeen = state.threadSeen;
      for (const m of action.messages) {
        if (m.threadLastReadSeq === undefined || m.parentID) continue;
        if (m.threadLastReadSeq > (threadSeen[m.id] ?? 0)) {
          if (threadSeen === state.threadSeen) threadSeen = { ...threadSeen };
          threadSeen[m.id] = m.threadLastReadSeq;
        }
      }

      // 62-8: history is the third path that can know a channel's newest
      // message, and it was the one that never told the conversation list. It
      // matters twice: a live push that raced this fetch is deduped by id and
      // brings no pointer of its own, and the 23g key-ready refetch is what
      // re-decrypts a body that first landed as the "key not available"
      // placeholder -- which the row would otherwise preview forever.
      //
      // STRICTLY newer only. At equal seq the pointer already holds a preview
      // from the live path, and a history row whose key has not settled would
      // replace good text with a placeholder.
      let nextActivity = state.activity;
      const newest = merged[merged.length - 1];
      if (newest && newest.seq > (state.activity[action.channelID]?.seq ?? 0)) {
        nextActivity = bumpActivity(state.activity, action.channelID, {
          msgID: newest.id,
          ts: newest.ts.getTime(),
          seq: newest.seq,
          senderUserID: newest.senderUserID ?? null,
          preview: newest.deleted ? DELETED_PREVIEW : previewText(newest.body),
          deleted: newest.deleted ?? false,
        });
      }

      return {
        ...state,
        messages: { ...state.messages, [action.channelID]: merged },
        activity: nextActivity,
        historyLoaded: { ...state.historyLoaded, [action.channelID]: true },
        // 55-1: raise-only. A later full page (e.g. the key-ready refetch of
        // the newest 50) must not clear what a short page already proved.
        historyComplete: action.complete
          ? { ...state.historyComplete, [action.channelID]: true }
          : state.historyComplete,
        threadSeen,
      };
    }

    case "attachments_merged": {
      // att-2: attach refs (from the channel-open window list query) onto the
      // matching already-loaded messages by id. Live pushes already carry their
      // own attachments; this only fills history rows. No-op for channels with
      // no loaded messages or no matching ids. We don't OVERWRITE an existing
      // non-empty attachments array (a live push may have set it first).
      const list = state.messages[action.channelID];
      if (!list || list.length === 0) return state;
      let changed = false;
      const next = list.map((m) => {
        const refs = action.byMessageID[m.id];
        if (!refs || refs.length === 0) return m;
        if (m.attachments && m.attachments.length > 0) return m;
        changed = true;
        return { ...m, attachments: refs };
      });
      if (!changed) return state;
      return {
        ...state,
        messages: { ...state.messages, [action.channelID]: next },
      };
    }

    case "friends_loaded":
      return {
        ...state,
        friends: action.friends,
        friendsLoaded: true,
        // Phase 9.6a: if the server sent pending buckets, store them.
        pendingIncoming: action.pendingIncoming ?? state.pendingIncoming,
        pendingOutgoing: action.pendingOutgoing ?? state.pendingOutgoing,
        blocked: action.blocked ?? state.blocked,
      };

    case "message_send_refused": {
      const drop = (list: Message[]) =>
        list.some((m) => m.clientMsgID === action.clientMsgID)
          ? list.filter((m) => m.clientMsgID !== action.clientMsgID)
          : list;
      const messages: Record<string, Message[]> = {};
      for (const [cid, list] of Object.entries(state.messages)) messages[cid] = drop(list);
      const threadMessages: Record<string, Message[]> = {};
      for (const [tid, list] of Object.entries(state.threadMessages)) threadMessages[tid] = drop(list);
      return { ...state, messages, threadMessages };
    }

    case "open_create_modal":
      return { ...state, createModalOpen: true };

    case "close_create_modal":
      return { ...state, createModalOpen: false };

    // ---- Phase 09c-2: in-chat panel toggles ---------------------------

    case "open_panel":
      // Opening a panel: clear any stale form state from the OTHER
      // panel category so re-opens are predictable. Specifically:
      // opening "invites" clears any in-flight revoke error; opening
      // "profile" leaves email-change pendingSummary alone (we want
      // the user to see "your verification is pending" on revisits
      // until either dismissed or completed).
      //
      // Phase 9.6a hotfix: previously this case had an implicit
      // "anything-not-invites is profile" fallback, which mis-routed
      // the new "friends" panel into the profile slot. Now we
      // dispatch on action.panel explicitly so each value lands
      // where it belongs.
      if (action.panel === "invites") {
        return {
          ...state,
          openPanel: "invites",
          myInvites: {
            ...state.myInvites,
            revokeError: null,
          },
        };
      }
      if (action.panel === "friends") {
        return {
          ...state,
          openPanel: "friends",
          // Clear any stale add-flow error so a re-open starts clean.
          friendsPanel: {
            ...state.friendsPanel,
            addError: null,
          },
        };
      }
      if (action.panel === "members") {
        // Phase 23e: channel-members + key-status panel. No reducer-owned
        // form state; App fetches the recipient set via ChannelCrypto.
        return { ...state, openPanel: "members" };
      }
      if (action.panel === "governance") {
        // gov-2: governance panel. App loads the channel's proposals via
        // gov_list_proposals on open; no reducer-owned form state.
        return { ...state, openPanel: "governance" };
      }
      if (action.panel === "threads") {
        // 42-8: the thread inbox. App refetches a bigger page on open and warms
        // the channel keys the previews need; no reducer-owned form state.
        return { ...state, openPanel: "threads" };
      }
      if (action.panel === "reminders") {
        // 87-4: the reminders list. The branch must exist. Without it the
        // fallthrough below opens the profile panel. The reminder set is not
        // reducer state: App reads it from the local store.
        return { ...state, openPanel: "reminders" };
      }
      if (action.panel === "notifications") {
        // 50-4: notification rules. The panel talks to localStorage through
        // useRulesConfig directly; no reducer-owned form state.
        return { ...state, openPanel: "notifications" };
      }
      if (action.panel === "search") {
        // 61-2: message search. Query and scope are component-local; the
        // corpus it searches is state.messages, which App passes in.
        return { ...state, openPanel: "search" };
      }
      // Default: profile. Same behavior as before the hotfix for the
      // profile case specifically.
      return { ...state, openPanel: "profile" };

    case "close_panel":
      // Closing the panel: clear transient form state but preserve
      // the loaded items list (faster re-open). Specifically:
      //   - invites: clear create-form errors + revoke errors, but
      //     keep items[] and createForm draft text (user may
      //     re-open to finish typing).
      //   - profile: clear pendingSummary so re-open doesn't show
      //     stale "we sent X" copy from days ago.
      return {
        ...state,
        openPanel: null,
        profileRefreshing: false,
        myInvites: {
          ...state.myInvites,
          createForm: {
            ...state.myInvites.createForm,
            errorCode: null,
            errorMessage: null,
          },
          revokeError: null,
        },
        emailChange: {
          ...state.emailChange,
          errorCode: null,
          errorMessage: null,
          // Note: pendingSummary cleared on close so a future open
          // starts fresh; the actual change still happens via the
          // verify link.
          pendingSummary: null,
        },
      };

    case "profile_refresh_start":
      return { ...state, profileRefreshing: true };

    case "profile_refresh_done":
      return { ...state, profileRefreshing: false };

    // ---- Phase 09b sub-step 4/5b: auth-flow actions -------------------

    case "auth_config_loaded":
      // Config arrived. Only flip stage if we're still bootstrapping
      // AND we don't already have a /me result that says we're authed.
      // (Sub-step 5b: bootstrap goes through /me first; config is
      // fetched lazily by RegisterScreen, so by the time it lands we
      // may already be on "registering" or "login".)
      return {
        ...state,
        authConfig: action.config,
      };

    case "auth_config_failed":
      // Couldn't reach /api/auth/config. Surface the message via the
      // registration form's error slot so something visible happens.
      return {
        ...state,
        registration: {
          ...state.registration,
          errorCode: "config_failed",
          errorMessage: `cannot reach server: ${action.message}`,
        },
      };

    case "auth_form_change":
      return {
        ...state,
        registration: {
          ...state.registration,
          [action.field]: action.value,
          // Typing clears any previous error on the touched field's
          // category. Simpler: any input clears the error banner.
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_form_submit_start":
      return {
        ...state,
        registration: {
          ...state.registration,
          busy: true,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_form_submit_error":
      return {
        ...state,
        registration: {
          ...state.registration,
          busy: false,
          errorCode: action.code,
          errorMessage: action.message,
        },
      };

    case "auth_registered":
      // Registration succeeded. Hold the result (incl. recovery words)
      // so RecoveryScreen can render. Clear the form so a back-button
      // accident doesn't leak it.
      //
      // Sub-step 5b: register/finish now Set-Cookies, so we ARE logged
      // in at this point. The recovery screen is just a notice; on
      // confirm we go straight to authed (no transitional-handoff).
      //
      // 31-11: also clear adminClaimUsername here — the admin claim
      // funnels its success into this same action, and the claim is
      // over once the account exists.
      return {
        ...state,
        authStage: "confirming-recovery",
        registrationResult: action.result,
        registration: {
          ...state.registration,
          busy: false,
          errorCode: null,
          errorMessage: null,
        },
        adminClaimUsername: null,
      };

    case "auth_recovery_confirmed":
      // User has confirmed they saved the recovery code. Recovery
      // words are cleared NOW (they MUST NOT linger in state any
      // longer). Stage flips straight to authed; the cookie was set
      // back on register/finish, so the WS will connect successfully.
      return {
        ...state,
        authStage: "authed",
        registrationResult: null,
      };

    // ---- Phase 09b sub-step 5b: login + session ----------------------

    case "auth_login_form_change":
      return {
        ...state,
        login: {
          ...state.login,
          [action.field]: action.value,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_login_submit_start":
      return {
        ...state,
        login: {
          ...state.login,
          busy: true,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_login_submit_error":
      return {
        ...state,
        login: {
          ...state.login,
          busy: false,
          errorCode: action.code,
          errorMessage: action.message,
        },
      };

    case "auth_logged_in":
      // Authentication ceremony completed. Server has set the cookie;
      // we hold the identity in `me` for display. Flip stage to authed
      // so the chat UI renders and the WS connects with our cookie.
      return {
        ...state,
        authStage: "authed",
        login: {
          ...state.login,
          busy: false,
          errorCode: null,
          errorMessage: null,
        },
        me: {
          userID: action.result.userID,
          username: action.result.username,
          displayName: action.result.displayName,
          role: action.result.role,
          // /authenticate/finish doesn't return email; left empty.
          // Bootstrap /me call (next refresh) will fill it.
          email: "",
          emailVerifiedAt: "",
          sessionExpiresAt: action.result.sessionExpiresAt,
        },
      };

    case "auth_me_loaded":
      // Bootstrap /me returned a valid session. Go directly to authed;
      // skip login + registration entirely. The WS will use the
      // existing cookie.
      return {
        ...state,
        authStage: "authed",
        me: action.me,
      };

    case "auth_me_absent":
      // Bootstrap /me returned 401 (no session). Show LoginScreen by
      // default; the screen has a link to RegisterScreen for users
      // without an account.
      return {
        ...state,
        authStage: "login",
        me: null,
      };

    case "auth_logged_out":
      // User initiated logout (or server invalidated the session).
      // Clear me + every form + recovery state and return to
      // LoginScreen.
      return {
        ...state,
        authStage: "login",
        me: null,
        login: {
          username: "",
          busy: false,
          errorCode: null,
          errorMessage: null,
        },
        registration: {
          username: "",
          displayName: "",
          email: "",
          inviteToken: "",
          showAdvanced: false,
          busy: false,
          errorCode: null,
          errorMessage: null,
        },
        registrationResult: null,
        // Phase 09c-2: clear URL-driven and panel-driven state so a
        // subsequent re-login from the same tab starts clean.
        inviteContext: null,
        verifyEmailChange: null,
        myInvites: {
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
        },
        emailChange: {
          draft: "",
          busy: false,
          errorCode: null,
          errorMessage: null,
          pendingSummary: null,
        },
        openPanel: null,
        profileRefreshing: false,
      };

    case "auth_go_register":
      // User clicked "no account? register" on LoginScreen.
      return {
        ...state,
        authStage: "registering",
        login: {
          ...state.login,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_go_login":
      // User clicked "have an account? log in" on RegisterScreen.
      return {
        ...state,
        authStage: "login",
        registration: {
          ...state.registration,
          errorCode: null,
          errorMessage: null,
        },
      };

    // ---- recovery reset (09b sub-step 6; reworked in 31-13) ---------

    case "auth_go_recovery":
      // User clicked "lost access? recover" on the login screen. Carry the
      // username over so it isn't retyped; everything else the flow needs
      // (phrase, new password, TOTP codes) stays local to the screen so no
      // credential material lands in app state.
      return {
        ...state,
        authStage: "recovery-login",
        login: { ...state.login, username: action.username ?? state.login.username },
      };

    case "auth_recovery_reset_done":
      // Password (and possibly TOTP) reset, session minted, new recovery
      // words already acknowledged on-screen. Offer a passkey on this
      // device before entering the chat -- the user is likely here because
      // this device had none.
      return {
        ...state,
        authStage: "offer-passkey-after-recovery",
        me: action.me,
      };

    case "auth_passkey_offer_done":
      // md-6: the user either enrolled a passkey on this device or
      // skipped the offer. Either way, proceed to the chat.
      return {
        ...state,
        authStage: "authed",
      };

    // ---- Phase 09c-2: URL-driven flows ------------------------------

    case "auth_invite_detected":
      // AuthGate parsed ?invite=<token> from the URL at boot. Flip
      // to the new stage; RegisterFromInviteScreen will trigger the
      // peek and render accordingly.
      return {
        ...state,
        authStage: "registering-from-invite",
        inviteContext: {
          token: action.token,
          peekStatus: "loading",
          peek: null,
          errorMessage: "",
        },
        // Pre-fill the registration form's invite token so a submit
        // carries it. Email will be pre-filled from the peek response
        // when it lands.
        registration: {
          ...state.registration,
          inviteToken: action.token,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_invite_peek_loaded": {
      // Peek returned. Status from the server: active = usable;
      // used/revoked/expired = display-only with "this invite has
      // been X" copy and a "register normally / log in" escape.
      // Pre-fill the registration form's email from the peek.
      const prev = state.inviteContext;
      if (!prev) return state;
      return {
        ...state,
        inviteContext: {
          ...prev,
          peekStatus: action.status,
          peek: action.peek,
          errorMessage: "",
        },
        registration: {
          ...state.registration,
          email: action.status === "active" ? action.peek.email : state.registration.email,
          errorCode: null,
          errorMessage: null,
        },
      };
    }

    case "auth_invite_peek_failed": {
      // Peek failed: malformed token (400), unknown token (404),
      // server error (500), or network failure. Show an error
      // screen with the "register normally" escape.
      const prev = state.inviteContext;
      if (!prev) return state;
      return {
        ...state,
        inviteContext: {
          ...prev,
          peekStatus: "error",
          peek: null,
          errorMessage: action.message,
        },
      };
    }

    case "auth_invite_dismissed":
      // User clicked the escape link. Clear inviteContext and the
      // pre-filled invite token; flip to login so they can decide
      // what to do next (register normally, log in, recover).
      return {
        ...state,
        authStage: "login",
        inviteContext: null,
        registration: {
          ...state.registration,
          inviteToken: "",
          email: "",
          errorCode: null,
          errorMessage: null,
        },
      };

    case "auth_verify_email_detected":
      // AuthGate parsed ?verify_email=<token> from the URL at boot.
      // Flip to the verifying stage; VerifyEmailChangeScreen will
      // fire the verify call on mount.
      return {
        ...state,
        authStage: "verifying-email-change",
        verifyEmailChange: {
          token: action.token,
          phase: "loading",
          newEmail: "",
          errorCode: "",
          errorMessage: "",
        },
      };

    case "auth_verify_email_succeeded":
      // The verify call returned 200; users.email was updated server-
      // side. Flip phase so the screen can render the success copy.
      // If the user is currently authed in this tab, also mutate
      // state.me.email so any panel that re-renders sees the new
      // value without a /me refresh.
      return {
        ...state,
        verifyEmailChange: state.verifyEmailChange
          ? {
              ...state.verifyEmailChange,
              phase: "success",
              newEmail: action.newEmail,
              errorCode: "",
              errorMessage: "",
            }
          : null,
        me: state.me
          ? { ...state.me, email: action.newEmail }
          : state.me,
      };

    case "me_avatar_frame_set":
      // 115-6: the same local patch as the email above. The directory
      // omits the caller, so this is the only place your own frame lives.
      return {
        ...state,
        me: state.me ? { ...state.me, avatarFrame: action.frame } : state.me,
      };

    case "me_persona_set":
      // 152-2: the same local patch as for the frame. The directory omits the
      // caller, so me.persona is the only place that holds your own persona.
      return {
        ...state,
        me: state.me ? { ...state.me, persona: action.persona } : state.me,
      };

    case "auth_verify_email_failed":
      return {
        ...state,
        verifyEmailChange: state.verifyEmailChange
          ? {
              ...state.verifyEmailChange,
              phase: "failure",
              errorCode: action.code,
              errorMessage: action.message,
            }
          : null,
      };

    case "auth_verify_email_dismissed":
      // User clicked through the success/failure card. Clear the
      // verify state and decide where to send them: if they were
      // already authed (me is set), close the modal-equivalent by
      // returning to authed; otherwise to login.
      return {
        ...state,
        authStage: state.me ? "authed" : "login",
        verifyEmailChange: null,
      };

    // ---- 31-11: admin claim (URL-driven) ----------------------------

    case "auth_admin_claim_detected":
      // AuthGate saw ?admin_token=<token> and the server confirmed the
      // account is still claimable. Go straight to the signup wizard
      // with the username fixed. Mutually exclusive with the other
      // URL-driven flows: AuthGate checks admin_token AFTER invite and
      // verify_email, so a URL carrying both belongs to whichever
      // AuthGate saw first.
      return {
        ...state,
        authStage: "registering",
        adminClaimUsername: action.username,
      };

    // ---- Phase 09c-2: InvitesPanel data -----------------------------

    case "invites_load_start":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          loading: true,
          loadError: null,
        },
      };

    case "invites_load_succeeded":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          items: action.items,
          loading: false,
          loadError: null,
        },
      };

    case "invites_load_failed":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          loading: false,
          loadError: action.message,
        },
      };

    case "invites_create_form_change":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          createForm: {
            ...state.myInvites.createForm,
            [action.field]: action.value,
            errorCode: null,
            errorMessage: null,
          },
        },
      };

    case "invites_create_submit_start":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          createForm: {
            ...state.myInvites.createForm,
            busy: true,
            errorCode: null,
            errorMessage: null,
          },
        },
      };

    case "invites_create_submit_error":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          createForm: {
            ...state.myInvites.createForm,
            busy: false,
            errorCode: action.code,
            errorMessage: action.message,
          },
        },
      };

    case "invites_create_submit_succeeded":
      // Prepend the new invite to the items list so it appears at
      // the top of the panel. Clear the form for the next create.
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          items: [action.invite, ...(state.myInvites.items ?? [])],
          createForm: {
            email: "",
            note: "",
            busy: false,
            errorCode: null,
            errorMessage: null,
          },
        },
      };

    case "invites_revoke_start":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          revokingToken: action.token,
          revokeError: null,
        },
      };

    case "invites_revoke_succeeded":
      // Server returned 204. Update the local row's status to
      // "revoked" rather than removing it -- users find it
      // disorienting when revoking makes the row vanish, and the
      // server actually keeps the row for audit anyway.
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          items: (state.myInvites.items ?? []).map((inv) =>
            inv.token === action.token
              ? { ...inv, status: "revoked", revoked_at: new Date().toISOString(), url: undefined }
              : inv
          ),
          revokingToken: null,
          revokeError: null,
        },
      };

    case "invites_revoke_failed":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          revokingToken: null,
          revokeError: {
            token: action.token,
            code: action.code,
            message: action.message,
          },
        },
      };

    case "invites_revoke_error_cleared":
      return {
        ...state,
        myInvites: {
          ...state.myInvites,
          revokeError: null,
        },
      };

    // ---- Phase 09c-2: ProfilePanel email-change ---------------------

    case "email_change_draft_change":
      return {
        ...state,
        emailChange: {
          ...state.emailChange,
          draft: action.value,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "email_change_submit_start":
      return {
        ...state,
        emailChange: {
          ...state.emailChange,
          busy: true,
          errorCode: null,
          errorMessage: null,
        },
      };

    case "email_change_submit_error":
      return {
        ...state,
        emailChange: {
          ...state.emailChange,
          busy: false,
          errorCode: action.code,
          errorMessage: action.message,
        },
      };

    case "email_change_submit_succeeded":
      return {
        ...state,
        emailChange: {
          ...state.emailChange,
          busy: false,
          draft: "",
          errorCode: null,
          errorMessage: null,
          pendingSummary: {
            newEmail: action.newEmail,
            expiresAt: action.expiresAt,
          },
        },
      };

    case "email_change_dismissed":
      // User clicked "ok" on the pending-change summary; clear it
      // so the form re-renders ready for another draft.
      return {
        ...state,
        emailChange: {
          ...state.emailChange,
          pendingSummary: null,
        },
      };

    case "auth_me_email_updated":
      // Used by VerifyEmailChangeScreen (and the in-panel verify
      // path if we ever add one) to keep `me` in sync locally.
      return {
        ...state,
        me: state.me ? { ...state.me, email: action.newEmail } : state.me,
      };

    // ---- Phase 9.6a: friends panel cases --------------------------------

    case "friends_panel_tab_change":
      return {
        ...state,
        friendsPanel: { ...state.friendsPanel, activeTab: action.tab },
      };

    case "friends_add_input_change":
      return {
        ...state,
        friendsPanel: { ...state.friendsPanel, addInput: action.value },
      };

    case "friends_add_clear_error":
      return {
        ...state,
        friendsPanel: { ...state.friendsPanel, addError: null },
      };

    case "friends_add_start":
      return {
        ...state,
        friendsPanel: { ...state.friendsPanel, addBusy: true, addError: null },
      };

    case "friends_add_failed":
      return {
        ...state,
        friendsPanel: {
          ...state.friendsPanel,
          addBusy: false,
          addError: action.error,
        },
      };

    case "friends_add_succeeded":
      return {
        ...state,
        friendsPanel: {
          ...state.friendsPanel,
          addBusy: false,
          addInput: "",
          addError: null,
          // After a successful add, jump the user to the "pending"
          // tab where the new outgoing request will appear once the
          // friend_list re-fetch lands.
          activeTab: "pending",
        },
      };

    case "friends_action_start":
      return {
        ...state,
        friendsPanel: {
          ...state.friendsPanel,
          pendingActionUserID: action.userID,
        },
      };

    case "friends_action_done":
      return {
        ...state,
        friendsPanel: {
          ...state.friendsPanel,
          pendingActionUserID:
            state.friendsPanel.pendingActionUserID === action.userID
              ? null
              : state.friendsPanel.pendingActionUserID,
        },
      };

    // ---- Phase 9.6b: roster-driven DM creation --------------------------

    case "dm_pending_set":
      return { ...state, dmPendingForUserID: action.userID };

    case "dm_pending_clear":
      return { ...state, dmPendingForUserID: null };

    // ---- Phase 9.6c: presence ---------------------------------------

    case "presence_set":
      return {
        ...state,
        presence: { ...state.presence, [action.userID]: action.state },
        // 92-2: only a usable timestamp is stored; anything else leaves the
        // last known one alone. This is what makes "last seen" work at all
        // for an offline friend: the server DELETES device_presence rows on
        // disconnect (ClearDevicePresence), so the aggregate for someone who
        // just left is a zero time.Time -- a large negative UnixMilli, not a
        // missing field. Overwriting with it would throw away the last
        // heartbeat we saw while they were online, which is the answer.
        lastSeen:
          action.at === undefined || action.at <= 0
            ? state.lastSeen
            : { ...state.lastSeen, [action.userID]: action.at },
      };

    case "presence_clear": {
      // Drop this user_id from the presence map. Used when an
      // ex-friend should no longer have presence tracked.
      if (!(action.userID in state.presence) && !(action.userID in state.lastSeen)) {
        return state;
      }
      const next: typeof state.presence = { ...state.presence };
      delete next[action.userID];
      const nextSeen: typeof state.lastSeen = { ...state.lastSeen };
      delete nextSeen[action.userID];
      return { ...state, presence: next, lastSeen: nextSeen };
    }

    case "presence_reset":
      // Used on WS disconnect / re-connect: clear all known presence
      // so the next subscribe round-trip rebuilds the map cleanly.
      return { ...state, presence: {}, lastSeen: {} };

    // ---- Phase 9.6j: manual presence override ---------------------------

    case "presence_mode_set":
      return { ...state, myPresenceMode: action.mode };

    case "my_effective_presence_set":
      return { ...state, myEffectivePresence: action.state };

    // ---- Phase 9.7a: preferences --------------------------------------

    case "prefs_loaded":
      // Initial load after prefs_get_ack. Marks prefsLoaded true so
      // effects that wait for prefs (like theme application) can fire.
      return {
        ...state,
        prefs: action.prefs,
        prefsLoaded: true,
      };

    case "prefs_merged":
      // Either prefs_set_ack (echo of our own write) or prefs_changed
      // (push from another device of the same user). Server has
      // already merged; we just replace our cached copy.
      return {
        ...state,
        prefs: action.prefs,
        prefsLoaded: true,
      };

    // ---- Phase 10b: threading -----------------------------------------

    case "open_thread": {
      // No-op if it's already open.
      if (
        state.openThread &&
        state.openThread.channelID === action.channelID &&
        state.openThread.threadID === action.threadID
      ) {
        return state;
      }
      // Phase 10d: bump threadSeen for this thread to the current
      // max reply seq we know about. Sources: threadMessages
      // (replies arrived via push or fetch) + the parent's
      // lastReplySeq from the main feed (covers replies we
      // haven't fetched yet).
      const repliesNow = state.threadMessages[action.threadID] ?? [];
      const localMax = repliesNow.reduce(
        (max, r) => (r.seq > max ? r.seq : max),
        0,
      );
      const channelList = state.messages[action.channelID] ?? [];
      const parent = channelList.find((x) => x.id === action.threadID);
      const remoteMax = parent?.lastReplySeq ?? 0;
      const seenMax = Math.max(localMax, remoteMax);
      return {
        ...state,
        openThread: {
          channelID: action.channelID,
          threadID: action.threadID,
        },
        threadSeen:
          seenMax > (state.threadSeen[action.threadID] ?? 0)
            ? { ...state.threadSeen, [action.threadID]: seenMax }
            : state.threadSeen,
      };
    }

    case "close_thread":
      if (state.openThread === null) return state;
      return { ...state, openThread: null };

    case "thread_seen_bump":
      return {
        ...state,
        threadSeen: { ...state.threadSeen, [action.threadID]: action.seq },
      };

    // 42-4: the durable cursor arriving from the server -- either as the ack
    // for our own mark_thread_read or as the push telling us another of this
    // user's devices read the thread.
    //
    // Monotonic, and identity-preserving when nothing moves, like bumpUnread:
    // the push lands on every device including ones already caught up, and a
    // fresh object there would re-render the whole feed for no reason.
    case "thread_read_state": {
      const cur = state.threadSeen[action.threadID] ?? 0;
      if (action.lastReadSeq <= cur) return state;
      return {
        ...state,
        threadSeen: { ...state.threadSeen, [action.threadID]: action.lastReadSeq },
      };
    }

    // ---- 42-7: the thread inbox ---------------------------------------

    case "thread_inbox_loaded": {
      // 42-9: rows arrive from the server as metadata plus CIPHERTEXT, so a
      // refetch carries no decrypted previews -- and a refetch is routine
      // (opening the panel, reading a thread, a reply to a thread we hold no
      // row for).
      // Dropping the plaintext we already have would put every row back on its
      // skeleton and wait for a decrypt pass to run again, so previews the
      // pointers say are still current are carried across.
      const held = new Map<string, ThreadInboxRow>();
      for (const r of [...state.threadInboxActive, ...state.threadInboxAgedUnread]) {
        held.set(r.threadID, r);
      }
      const keepPreviews = (row: ThreadInboxRow): ThreadInboxRow => {
        const prev = held.get(row.threadID);
        if (!prev) return row;
        // Seq equality is the test: a newer reply (or a newly edited head)
        // arrives with a different pointer, and its stale plaintext must not
        // outlive it.
        const lastReplyBody =
          row.lastReplyBody ??
          (prev.lastReplySeq === row.lastReplySeq ? prev.lastReplyBody : undefined);
        const headBody =
          row.headBody ?? (prev.headSeq === row.headSeq ? prev.headBody : undefined);
        if (lastReplyBody === row.lastReplyBody && headBody === row.headBody) return row;
        return { ...row, lastReplyBody, headBody };
      };
      // Appending pages the active list; the aged list is first-page-only and
      // is always replaced wholesale (there is nothing to page through).
      const incomingActive = action.active.map(keepPreviews);
      const active = action.append
        ? dedupeThreadRows([...state.threadInboxActive, ...incomingActive])
        : dedupeThreadRows(incomingActive);
      return {
        ...state,
        threadInboxActive: active,
        threadInboxAgedUnread: action.append
          ? state.threadInboxAgedUnread
          : dedupeThreadRows(action.agedUnread.map(keepPreviews)),
        threadInboxLoaded: true,
        threadInboxHasMoreActive: action.hasMoreActive,
        threadInboxUnreadTotal: action.unreadTotal,
        threadInboxWindowHours: action.windowHours,
        // Whatever prompted a refetch has now been answered.
        threadInboxStale: false,
      };
    }

    case "thread_inbox_previews": {
      // Fill one channel's decrypted previews in place. Identity-preserving
      // when nothing changes: this fires once per channel as keys settle, and a
      // fresh array each time would re-render the whole panel per channel.
      let touched = false;
      const fill = (rows: ThreadInboxRow[]): ThreadInboxRow[] => {
        let changed = false;
        const next = rows.map((r) => {
          if (r.channelID !== action.channelID) return r;
          const p = action.previews[r.threadID];
          if (!p) return r;
          if (p.headBody === r.headBody && p.lastReplyBody === r.lastReplyBody) return r;
          changed = true;
          return {
            ...r,
            headBody: p.headBody ?? r.headBody,
            lastReplyBody: p.lastReplyBody ?? r.lastReplyBody,
          };
        });
        if (!changed) return rows;
        touched = true;
        return next;
      };
      const active = fill(state.threadInboxActive);
      const aged = fill(state.threadInboxAgedUnread);
      if (!touched) return state;
      return { ...state, threadInboxActive: active, threadInboxAgedUnread: aged };
    }

    case "thread_mention_set":
      if (state.threadMentions[action.threadID]) return state;
      return {
        ...state,
        threadMentions: { ...state.threadMentions, [action.threadID]: true },
      };

    case "open_thread_from_inbox":
      // Deliberately one action: set_active_channel nulls openThread, so
      // dispatching the two separately works only by ordering luck. The thread
      // fetch effect and ThreadPanel take it from here -- no new rendering code.
      return {
        ...state,
        activeChannelID: action.channelID,
        activeChannelAutoPicked: false, // 130-5: selection
        openThread: { channelID: action.channelID, threadID: action.threadID },
        // 53-1: opening a thread is asking to read it.
        parked: false,
        // 53-4: and it is a navigation, so the remembered screen goes with it.
        parkedReturn: null,
        // Same freeze the channel switch does, so the "new messages" divider
        // behaves as it would have on a normal channel open.
        unreadMarks: markForChannel(state.unread, action.channelID),
      };

    case "thread_loaded": {
      // Phase 10c: server returned a thread's replies. Merge with
      // anything we already have (in case a push arrived before the
      // fetch_thread_ack came back) and sort by seq.
      const existing = state.threadMessages[action.threadID] ?? [];
      const existingByID = new Map(existing.map((m) => [m.id, m]));
      for (const m of action.messages) {
        existingByID.set(m.id, m); // server version overwrites local
      }
      const merged = Array.from(existingByID.values()).sort(
        (a, b) => a.seq - b.seq,
      );
      return {
        ...state,
        threadMessages: { ...state.threadMessages, [action.threadID]: merged },
        threadLoaded: { ...state.threadLoaded, [action.threadID]: true },
      };
    }

    // ---- Phase 09d-2b: admin panel routing -------------------------

    case "route_to_admin":
      return { ...state, route: "admin" };

    case "route_to_chat":
      // Reset most of the admin panel on exit so a fresh open
      // starts clean (empty search, page 1, no errors). EXCEPT
      // for the blacklist add form (Phase 9.5 C3): an admin
      // who's typed an email + reason and then accidentally
      // clicked 'back to chat' would lose that work. Preserve
      // the form so it's still there next time they open the
      // panel.
      return {
        ...state,
        route: "chat",
        adminPanel: {
          ...initialAdminPanelState,
          blacklist: {
            ...initialAdminPanelState.blacklist,
            addForm: state.adminPanel.blacklist.addForm,
          },
        },
      };

    // ---- Phase 09d-2b: admin users tab ----------------------------

    case "admin_tab_change":
      return {
        ...state,
        adminPanel: { ...state.adminPanel, activeTab: action.tab },
      };

    case "admin_users_search_change":
      // q changed → reset offset to 0 (new search starts at page 1)
      // AND set searchPending so the data-loading effect knows to
      // debounce.
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            q: action.q,
            offset: 0,
            searchPending: true,
          },
        },
      };

    case "admin_users_page_change":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            offset: action.offset,
            // page change is not a search change; don't debounce.
            searchPending: false,
          },
        },
      };

    case "admin_users_refresh":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            refreshTick: state.adminPanel.users.refreshTick + 1,
            searchPending: false,
          },
        },
      };

    case "admin_users_load_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            loading: true,
            loadError: null,
          },
        },
      };

    case "admin_users_load_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            users: action.users,
            total: action.total,
            limit: action.limit,
            offset: action.offset,
            loading: false,
            loadError: null,
            searchPending: false,
          },
        },
      };

    case "admin_users_load_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            loading: false,
            loadError: action.message,
            searchPending: false,
          },
        },
      };

    case "admin_users_action_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            pendingActionUserID: action.userID,
            actionError: null,
          },
        },
      };

    case "admin_users_action_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            pendingActionUserID: null,
            actionError: null,
          },
        },
      };

    case "admin_users_action_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            pendingActionUserID: null,
            actionError: `${action.action} failed: ${action.message}`,
          },
        },
      };

    case "admin_users_action_error_dismissed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: { ...state.adminPanel.users, actionError: null },
        },
      };

    case "admin_users_confirm_open":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: {
            ...state.adminPanel.users,
            confirm: { userID: action.userID, action: action.action },
          },
        },
      };

    case "admin_users_confirm_close":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          users: { ...state.adminPanel.users, confirm: null },
        },
      };

    // ---- Phase 09d-2b: admin blacklist tab ------------------------

    case "admin_blacklist_page_change":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            offset: action.offset,
          },
        },
      };

    case "admin_blacklist_refresh":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            refreshTick: state.adminPanel.blacklist.refreshTick + 1,
          },
        },
      };

    case "admin_blacklist_load_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            loading: true,
            loadError: null,
          },
        },
      };

    case "admin_blacklist_load_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            entries: action.entries,
            total: action.total,
            limit: action.limit,
            offset: action.offset,
            loading: false,
            loadError: null,
          },
        },
      };

    case "admin_blacklist_load_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            loading: false,
            loadError: action.message,
          },
        },
      };

    case "admin_blacklist_add_form_change":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            addForm: {
              ...state.adminPanel.blacklist.addForm,
              [action.field]: action.value,
            },
            addError: null,
          },
        },
      };

    case "admin_blacklist_add_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            addBusy: true,
            addError: null,
          },
        },
      };

    case "admin_blacklist_add_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            addBusy: false,
            addError: null,
            // Clear the form on success.
            addForm: { email: "", reason: "" },
          },
        },
      };

    case "admin_blacklist_add_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            addBusy: false,
            addError: action.message,
          },
        },
      };

    case "admin_blacklist_add_error_dismissed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: { ...state.adminPanel.blacklist, addError: null },
        },
      };

    case "admin_blacklist_remove_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            pendingRemoveEmail: action.email,
            removeError: null,
          },
        },
      };

    case "admin_blacklist_remove_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            pendingRemoveEmail: null,
            removeError: null,
          },
        },
      };

    case "admin_blacklist_remove_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: {
            ...state.adminPanel.blacklist,
            pendingRemoveEmail: null,
            removeError: action.message,
          },
        },
      };

    case "admin_blacklist_remove_error_dismissed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          blacklist: { ...state.adminPanel.blacklist, removeError: null },
        },
      };

    // 162-3: the reports tab. A status change starts at the first page.
    // A resolve loads the list again whether it worked or not, so the list
    // catches up when another administrator resolved the report first.
    case "admin_reports_status_change":
      return withReports(state, { status: action.status, offset: 0 });

    case "admin_reports_page_change":
      return withReports(state, { offset: action.offset });

    case "admin_reports_refresh":
      return withReports(state, { refreshTick: state.adminPanel.reports.refreshTick + 1 });

    case "admin_reports_load_start":
      return withReports(state, { loading: true, loadError: null });

    case "admin_reports_load_succeeded":
      return withReports(state, {
        reports: action.reports,
        total: action.total,
        limit: action.limit,
        offset: action.offset,
        loading: false,
        loadError: null,
      });

    case "admin_reports_load_failed":
      return withReports(state, { loading: false, loadError: action.message });

    case "admin_reports_resolve_start":
      return withReports(state, { pendingResolveID: action.id, resolveError: null });

    case "admin_reports_resolve_succeeded":
      return withReports(state, {
        pendingResolveID: null,
        refreshTick: state.adminPanel.reports.refreshTick + 1,
      });

    case "admin_reports_resolve_failed":
      return withReports(state, {
        pendingResolveID: null,
        resolveError: action.message,
        refreshTick: state.adminPanel.reports.refreshTick + 1,
      });

    case "admin_reports_resolve_error_dismissed":
      return withReports(state, { resolveError: null });

    // 129-3: the settings tab. A load keeps the last values on screen while
    // it runs. A save shows the flipped switch at once (a controlled check
    // box that snaps back while the request runs reads as a refusal), and
    // the server's answer (the full settings) replaces it; after a failure
    // the panel re-reads, so the row returns to what is stored.
    case "admin_settings_load_start":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: { ...state.adminPanel.settings, loading: true, loadError: null },
        },
      };
    case "admin_settings_load_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: {
            ...state.adminPanel.settings,
            values: action.values,
            loading: false,
            loadError: null,
          },
        },
      };
    case "admin_settings_load_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: { ...state.adminPanel.settings, loading: false, loadError: action.message },
        },
      };
    case "admin_settings_save_start": {
      const cur = state.adminPanel.settings.values;
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: {
            ...state.adminPanel.settings,
            values: cur ? { ...cur, ...action.patch } : cur,
            saving: true,
            saveError: null,
          },
        },
      };
    }
    case "admin_settings_save_succeeded":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: {
            ...state.adminPanel.settings,
            values: action.values,
            saving: false,
            saveError: null,
          },
        },
      };
    case "admin_settings_save_failed":
      return {
        ...state,
        adminPanel: {
          ...state.adminPanel,
          settings: { ...state.adminPanel.settings, saving: false, saveError: action.message },
        },
      };
  }
}
