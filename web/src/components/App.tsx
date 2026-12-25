// chalk top-level component (phase 08b).
//
// Channel-aware version. Lays out as a 2-column grid: sidebar (channel
// list + create button) on the left, message pane on the right.
//
// Side effects (sending WS frames in response to state changes) live
// here as useEffect hooks. The reducer is pure.
//
// Phase 08b flow:
//   - On WS open + welcome, fire list_channels to load the sidebar.
//   - On set_active_channel, if history not yet loaded, fire fetch_history.
//   - On incoming channel_event{added}, dispatch channel_added AND
//     send subscribe_channel to start receiving messages in the new channel.
//   - On open_create_modal, if friends not yet loaded, fire friend_list.

import { resolveNickHue } from "../chat/nickcolor";
import { threadsNeedingYouCount, type ThreadLine } from "../chat/threadinbox";
import { TYPING_PING_MS } from "../chat/typing";
import { typingStore } from "../chat/typing-store";
import { burstStore, useHotChannels } from "../chat/burst-store"; // 115-2
import { waveStore, useWaves } from "../chat/wave-store"; // 115-3
import { Flame } from "./Flame"; // 115-2
import { SeasonScene } from "./SeasonScene"; // 129-9
import { alwaysOn, nightFor, seasonFor } from "../season/seasons"; // 129-1
import { setNightFrame } from "../voice/night-frame"; // 129-6
import { mentionsHandle } from "../chat/mentions";
import { threadTitle, attachmentTitle } from "../chat/threadtitle";
import { notifySounds, type NotifySounds } from "../notify";
import { categoryForMessage } from "../notify/classify";
import { publishNotifyEvent, subscribeNotifyEvents } from "../notify/bus";
import { badgeCount } from "../notify/badge";
import { notifyBanners } from "../notify/banners";
import {
  dropBrowserSubscription,
  installPushOpenListener,
  onPushSubscribed,
  reconcilePush,
} from "../notify/push";
import { installIOSOpenListener, reconcileNativePush, setNativeBadge } from "../notify/ios-push";
import { iosShellPresent, nativeShellBridge, requestServerSwitch } from "../ios-shell";
import { wakeKey, wakeSet } from "../chat/reminder-wake"; // 87-7
import { clearPlace, loadPlace, placeOpens, savePlace, type Place } from "../chat/place"; // 143-2
import { parseOpenURL } from "../sw-logic";
import { titleController } from "../notify/title";
import { actionsFor, fromBlockedSender, resolvePriority, type RulesConfig } from "../notify/rules";
import { loadRulesConfig, subscribeRulesConfig } from "../notify/rules-store";
import { RulesSync } from "../notify/rules-sync";
import { PeerAudioSync } from "../voice/peer-audio-sync"; // 66-3
import { loadSoundPrefs, subscribeSoundPrefs } from "../notify/prefs";
import {
  channelEventNotifies,
  friendEventNotifies,
  governanceEventNotifies,
  voiceCallStarted,
} from "../notify/events";
import { deleteActionFor, deleteLabelFor } from "../chat/deletepolicy";
import { canEditMessage, lastEditableMessage } from "../chat/editpolicy";
import { ownSet, toggle } from "../chat/reactions";
import { useIsMobile } from "../mobile";
import { compactBarShown, useDesktopFrame } from "../desktop-frame"; // 151-13b
import { FrameClaim, WindowControls } from "./WindowControls"; // 151-13b
import { useKeyboardSafeShell } from "../viewport";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "preact/hooks";
import {
  TypeMessage,
  TypeSendAck,
  TypeMessageDeleted,
  TypeMessageEdited,
  TypeSetReactions,
  TypeReactionUpdate,
  TypeFetchRevisions,
  TypeFetchReactions,
  TypeFetchReactionsAck,
  // Phase 11b-2: MLS welcome + commit_bundle
  // Phase 11c-2 PR 3: MLS commit broadcast + catchup
  TypeSend,
  TypeFetchThread,
  TypeFetchThreadAck,
  TypeError,
  TypeListChannels,
  TypeListChannelsAck,
  TypeFetchHistory,
  TypeFetchHistoryAck,
  TypeCreateChannel,
  TypeCreateChannelAck,
  TypeChannelEvent,
  TypeUpdateChannel, // 106-2
  TypeUpdateChannelAck,
  TypeSetAvatar, // 112-1
  TypeSetAvatarAck,
  TypeListAvatars,
  TypeListAvatarsAck,
  TypeAvatarUpdate,
  TypeSubscribeChannel,
  TypeFriendList,
  TypeFriendListAck,
  // Phase 9.6a: outgoing friend ops + incoming push.
  TypeFriendRequest,
  TypeFriendAccept,
  TypeFriendDecline,
  TypeFriendRemove,
  TypeFriendBlock,
  TypeFriendUnblock,
  TypeFriendEvent,
  // Phase 9.6c: presence wire types.
  TypePresence,
  TypePresenceSubscribe,
  TypePresenceSubscribeAck,
  TypePresenceUnsubscribe,
  // Phase 9.6j:
  TypePresenceUpdate,
  // Phase 9.7a:
  TypePrefsGet,
  TypePrefsGetAck,
  TypePrefsSet, // Phase 9.7b
  TypeReminderWakesSet, // 87-7
  type ReminderWakesAckPayload,
  type ReminderWakesSetPayload,
  TypePrefsSetAck,
  TypePrefsChanged,
  // 33-1: read cursors.
  TypeMarkRead,
  TypeMarkReadAck,
  TypeReadState,
  type MarkReadPayload,
  type ReadStatePayload,
  // 42-4: thread read cursors.
  TypeMarkThreadRead,
  TypeMarkThreadReadAck,
  TypeThreadReadState,
  type MarkThreadReadPayload,
  type ThreadReadStatePayload,
  // 43-1: typing indicators.
  TypeTyping,
  TypeTypingUpdate,
  type TypingPayload,
  type TypingUpdatePayload,
  // 42-6: the thread inbox.
  TypeThreadInbox,
  TypeThreadInboxAck,
  type ThreadInboxPayload,
  type ThreadInboxAckPayload,
  type ThreadInboxEntry,
  type Frame,
  type WelcomePayload,
  type ErrorPayload,
  // Phase 9.7a:
  type PrefsAckPayload,
  type MessagePayload,
  type SendAckPayload,
  type MessageDeletedPayload,
  type MessageEditedPayload,
  type FetchRevisionsPayload,
  type FetchRevisionsAckPayload,
  type ReactionUpdatePayload,
  type FetchReactionsAckPayload,
  // gov-2:
  TypeGovernanceEvent,
  GovEventModeChanged,
  GovEventProposalOpened,
  GovEventProposalUpdated,
  GovEventProposalResolved,
  type GovernanceEventPayload,
  type ProposalViewWire,
  TypeGovSetMode,
  TypeGovPropose,
  TypeGovVote,
  TypeGovCancel,
  TypeGovList,
  type GovListPayload,
  type GovListAckPayload,
  type SendPayload,
  type ChannelSummaryWire,
  type ListChannelsPayload,
  type ListChannelsAckPayload,
  type FetchHistoryPayload,
  type FetchHistoryAckPayload,
  type FetchThreadAckPayload,
  type CreateChannelPayload,
  type CreateChannelAckPayload,
  type ChannelEventPayload,
  type UpdateChannelPayload, // 106-2
  type UpdateChannelAckPayload,
  type ListAvatarsAckPayload, // 112-3
  type ListAvatarsPayload,
  type AvatarUpdatePayload,
  type SetAvatarAckPayload,
  type SetAvatarPayload,
  type SubscribeChannelPayload,
  type FriendListPayload,
  type FriendEventPayload,
  type FriendListAckPayload,
  // Phase 9.6c:
  type PresencePayload,
  type PresenceSubscribePayload,
  type PresenceUnsubscribePayload,
  // Phase 30 (30-4): voice pushes routed to the reducer + voiceBus.
  TypeVoiceSignal,
  TypeVoiceParticipantJoined,
  TypeVoiceParticipantLeft,
  TypeVoiceParticipantState,
  TypeVoicePurged, // 45-1: scratchpad destroyed
  TypeVoiceRoster, // 30-5: sidebar occupancy seed
  type VoiceRosterAckPayload,
  type VoiceParticipantJoinedPayload,
  type VoiceParticipantLeftPayload,
  type VoiceParticipantStatePayload,
  type VoicePurgedPayload,
  TypeServerNotice, // 46-1: the server is going down
  NoticeRestarting,
  type ServerNoticePayload,
  // 80-12: guest magic links (ephemeral rooms, owner-only).
  TypeEphemeralInviteMint,
  TypeEphemeralInviteList,
  TypeEphemeralInviteRevoke,
  TypeEphemeralEnd,
  type EphemeralInviteMintPayload,
  type EphemeralInviteMintAckPayload,
  type EphemeralInviteListPayload,
  type EphemeralInviteListAckPayload,
  type EphemeralInviteRevokePayload,
  type EphemeralEndPayload,
  TypeCallRing,
  TypeCallRingCancel,
  TypeCallRingEnd,
  TypeCallIncoming,
  TypeCallDecline,
  type CallIncomingPayload,
  type CallRingPayload,
  type CallRingAckPayload,
  type CallRingRefPayload,
  type CallRingEndPayload,
} from "../proto";
import {
  ENDED_NOTICE_MS,
  RING_REPEAT_MS,
  onIncoming,
  onIncomingEnd,
  onIncomingTimeout,
  onRingEnd,
  onRingTimeout,
  ringFailed,
  ringStarted,
  ringStatusLine,
  shouldLeaveCall,
  type IncomingRing,
  type OutgoingRing,
} from "../voice/dm-call";
import { IncomingCallCard } from "./IncomingCallCard";
import { mintGuestLink, buildJoinURL, hexToBytes as guestHexToBytes, bytesToBase64 as guestB64 } from "../crypto/guest-link";
import { countdownTickMs } from "../chat/countdown";
import { WSClient, getOrCreateDeviceId, clearDeviceId, randomUuid } from "../ws-client";
import { reducer } from "../state/reducer";
import { hasUnread, initialState, selectChatPrefs, selectJoinMuted, selectParkingLotPrefs, selectRosterPrefs, selectVoicePrefs, type Message, type ChannelSummary, type ProposalView, type ReactionSet, type ResolvedRosterPrefs, type ThreadInboxRow, type VoicePrefs } from "../state/types";
import { selectGiphyPref } from "../giphy/giphy";
import {
  selectLinkPreviewPref,
  effectiveLinkPreviewDomains,
} from "../linkpreview/linkpreview";
import { Logo } from "./Logo";
import { VersionLink } from "./VersionLink";
import { CONNECTION_LABELS, StatusBar } from "./StatusBar";
import { Sidebar } from "./Sidebar";
import { AddFriendIcon, CallIcon, ChannelGlyph, ChatsIcon, EndRoomIcon, GuestLinkIcon, SearchIcon } from "./icons";
// 62-6: Zuckermode -- the phone's unified conversation list.
import { ZuckerList } from "./ZuckerList";
import {
  buildConversationList,
  buildFriendList,
  buildVoiceOccupants,
  previewText,
} from "../chat/zucker";
import { clipboardText, messageText } from "../chat/bodytext";
// 64-3/64-4/64-10: swipe right = back, on every screen that has a "back".
import { useSwipeBack } from "../chat/use-swipe-back";
import { usePhoneHistory } from "../nav/use-phone-history"; // 135-3
import { historyDepth } from "../nav/phone-stack";
import { MessageList } from "./MessageList";
import { ChannelBanner } from "./ChannelBanner"; // 111-3
import { useDisplayPrefs } from "../display-prefs"; // 111-4
import { dmChannelsToList } from "../avatars/prefetch"; // 112-10: DMs to list ahead of time
import { ConfirmModal } from "./ConfirmModal";
import { ReminderModal } from "./ReminderModal";
import { ReportModal, type ReportTarget } from "./ReportModal";
import { Composer } from "./Composer";
import { TypingLine } from "./TypingLine";
import { JoinNotice } from "./JoinNotice"; // 82-8
import { RosterNoticeBar } from "./RosterNoticeBar"; // 83-7
// Phase 11c-2 PR 4: member-management modal.
import { ThreadPanel } from "./ThreadPanel";
// Phase 9.6d: heavy panels are lazy-loaded so the initial bundle
// can stay small. Each becomes a separate chunk file that fetches
// the first time the user opens that panel. Subsequent opens use
// the cached chunk; no second fetch. See ./LazyComponent.tsx for
// the loader implementation.
import { lazyComponent } from "./LazyComponent";
const InvitesPanel = lazyComponent(() =>
  import("./InvitesPanel").then((m) => m.InvitesPanel)
);
const ProfilePanel = lazyComponent(() =>
  import("./ProfilePanel").then((m) => m.ProfilePanel)
);
const AdminPanel = lazyComponent(() =>
  import("./AdminPanel").then((m) => m.AdminPanel)
);
const FriendsPanel = lazyComponent(() =>
  import("./FriendsPanel").then((m) => m.FriendsPanel)
);
const MembersPanel = lazyComponent(() =>
  import("./MembersPanel").then((m) => m.MembersPanel)
);
// 80-12: guest magic links for ephemeral rooms; creator-only, rarely open.
const EphemeralInviteModal = lazyComponent(() =>
  import("./EphemeralInviteModal").then((m) => m.EphemeralInviteModal)
);
const GovernancePanel = lazyComponent(() =>
  import("./GovernancePanel").then((m) => m.GovernancePanel)
);
// 50-4: notification rules + priorities.
const NotificationsPanel = lazyComponent(() =>
  import("./NotificationsPanel").then((m) => m.NotificationsPanel)
);
// 42-8: the thread inbox. Lazy for the same reason the other panels are -- most
// sessions never open it, and the dot that advertises it costs nothing.
// 87-4: the reminders panel is lazy for the same reason.
const RemindersPanel = lazyComponent(() =>
  import("./RemindersPanel").then((m) => m.RemindersPanel),
);
const ThreadInboxPanel = lazyComponent(() =>
  import("./ThreadInboxPanel").then((m) => m.ThreadInboxPanel)
);
// 61-2: message search.
const SearchPanel = lazyComponent(() =>
  import("./SearchPanel").then((m) => m.SearchPanel)
);
// 37-5: the reaction picker. Lazy for the same reason the composer's is --
// the emoji catalogue is static data most sessions never open.
const EmojiPicker = lazyComponent(() =>
  import("./EmojiPicker").then((m) => m.EmojiPicker)
);
import { CreateChannelModal } from "./CreateChannelModal";
import { QuickRoomModal } from "./QuickRoomModal"; // 130-3
import { QUICK_ROOM_TTL_SECS } from "../chat/create-rules"; // 130-3
import { DEFAULT_GROUP, effectiveGroup, knownGroups } from "../chat/channel-groups";
// 114: the roster's order model -- the reads live in the Sidebar, the writes
// (prune, then size-check, then send) live here with the rest of the prefs.
import {
  ROSTER_ORDER_FULL_HINT,
  prefsPatchFits,
  pruneRosterOrder,
  type LiveGroup,
} from "../chat/roster-order";
import { filterText, rosterLabel } from "../chat/channel-names"; // 106-3
import { pruneHidden, splitHidden, type HideMode } from "../chat/channel-hide";
import { HISTORY_PAGE_SIZE, pageMarksComplete } from "../chat/history-paging";
// 61-3: the full-history search crawl.
import {
  runDeepSearch,
  withTimeout,
  DEEP_PAGE_TIMEOUT_MS,
  type DeepSearchProgress,
} from "../chat/deep-search";
// Phase 30 (30-4): the minimal in-call surface + the frame bus that hands
// voice pushes from handleFrame to the mounted panel's VoiceCall.
import { VoiceCallPanel } from "./VoiceCallPanel";
import { PhoneCallBar } from "./PhoneCallBar"; // 135-5
import { PhoneCallSheet } from "./PhoneCallSheet"; // 135-5
import { NativeCallView } from "./NativeCallView"; // 140-5a
import { useNativeCalls } from "../voice/native-support";
import { LOGIN_SETTLE_MS, resetVoice } from "../voice/crash-hint";
import { PhoneRowSheet } from "./PhoneRowSheet"; // 135-8
import { VoiceSinks, useVoiceRoom } from "./VoiceDock";
import { VoiceMicStatus } from "./VoiceMicStatus"; // 160-1
import { CallRail } from "./CallRail"; // 131-1
import { RecIndicator } from "./RecIndicator"; // 131-9
import { useLiveBlinking } from "../voice-live"; // 157-1
import { MicSettingsDialog } from "./MicSettingsDialog"; // 44-3
import { SidebarResizer } from "./SidebarResizer";
import { ComposerResizer } from "./ComposerResizer";
import { voiceBus } from "../voice/bus";
import { voiceSession } from "../voice/session";
import { applyRemoteMicPrefs, setMicPrefsPublisher } from "../voice/mic-prefs"; // 44-4
import { installVoiceHotkeys } from "../voice/hotkeys";
import { installWakeLock } from "../voice/wake-lock"; // 135-7
import { installMediaSession } from "../voice/media-session"; // 135-7
import { toggleCamOrEnable } from "./VoiceControls";
import { installParkingHotkey } from "../parking-hotkey";
import { installIdleWatch, intendedPresence, type IdleWatch } from "../presence/idle";
import { useIdlePrefs } from "../presence/idle-prefs";
import {
  startSystemIdle,
  systemIdlePermission,
  type SystemIdlePermission,
} from "../presence/system-idle";
import { desktopIdlePresent, startDesktopIdle } from "../presence/desktop-idle";
import { AuthGate } from "../auth/AuthGate";
import { IdentitySetupScreen } from "../auth/IdentitySetupScreen";
import { UnsupportedBrowserScreen } from "../auth/UnsupportedBrowserScreen";
import { cryptoSupported } from "../crypto/support";
import { MigrationScreen } from "../auth/MigrationScreen"; // 31-9
import {
  clearIdentity,
  clearSpaceKeys,
  listVerifications,
  loadIdentity,
  loadVerification,
  saveVerification,
  subscribeVerifications,
} from "../crypto/idb";
import { PinSync, type PinSyncStatus } from "../crypto/pin-sync"; // 84-2
import { RemindersSync } from "../chat/reminders-sync"; // 87-2
import {
  REMINDER_MAX,
  activeCount,
  addReminder,
  dueNow,
  fireDue,
  firedCount,
  nextSweepDelay,
  markDone,
  panelRows,
  pendingFor,
  retireForMessage,
  snoozeReminder,
  type Reminder,
} from "../chat/reminders"; // 87-3
import {
  clearReminders,
  loadReminders,
  saveReminders,
  subscribeReminders,
} from "../chat/reminder-store"; // 87-2
import { type IdentityTransport } from "../crypto/identity-sync";
import { fetchTrustedIdentity, markManuallyVerified, memberTrust } from "../crypto/trust"; // 82-2, 82-8
import { computeSafetyNumber, digestToHex } from "../crypto/safety-number";
import type { MemberVerifyInfo } from "./MembersPanel";
import { describeKeyProvenance } from "../chat/keyprovenance"; // 82-8
import { removeMember, addMember, deleteMessage, editMessage } from "../crypto/spacekey-sync";
import {
  ChannelCrypto,
  type ChannelKeyStatus,
  type KeyProvenance,
} from "../crypto/channel-crypto";
// 83-2/83-3: signed sealed envelopes -- envelope field types for the send
// paths, the writer sequence, the pure verdict-into-row merge, and the
// revision-chain walk.
import {
  OBJ_MESSAGE,
  OBJ_EDIT,
  OBJ_REACTION_SET,
  type AttachmentBinding,
  type ReplyBinding,
  type MessageEnvelope,
  type EditEnvelope,
  type ReactionSetEnvelope,
} from "../crypto/envelope";
import { nextWseq } from "../crypto/wseq";
import { applyOpened, hexToBytes, bytesToHex, sigValid } from "../chat/verify";
import { verifyRevisionChain, classifyLiveEdit, type EditAncestry } from "../crypto/revisions";
import { base64ToBytes as b64ToBytes } from "../attachments/base64";
// att-2: attachment pipeline (send-side upload + receive-side controller),
// the transport list query for history backfill, and the ciphertext cache
// teardown (logout / settings "clear cached images").
import {
  uploadAttachment,
  wireRefToRef,
  makeAttachmentController,
  type AttachmentController,
} from "../attachments/pipeline";
import { listAttachments } from "../attachments/transport";
import { prepareBanner } from "../attachments/banner"; // 111-2
import { type BannerLayout, DEFAULT_BANNER, normalizeBanner } from "../state/banner"; // 111-7
import { BannerEditor } from "./BannerEditor"; // 111-9
import { BannerCropper } from "./BannerCropper"; // 112-2 reuses the cropper
import { AvatarNudge } from "./AvatarNudge"; // 112-6
import { WhatsNewNudge } from "./WhatsNewNudge"; // 116-2
import { latestWhatsNew, parseWhatsNewRead, unreadWhatsNew } from "../whats-new"; // 116-2
import { avatarRejectReason, prepareAvatar } from "../attachments/avatar"; // 112-2
import { clearCache as clearAttachmentCache } from "../attachments/cache";
import type { AttachmentRef, PendingAttachment } from "../attachments/types";
import { EncryptionIndicator } from "./EncryptionIndicator";
import { ServerPinWall } from "./ServerPinWall"; // 83-6
import { pinServerKey } from "../crypto/server-pin"; // 83-6
import { loadServerPin, saveServerPin, loadObservedRoster, saveObservedRoster } from "../crypto/idb"; // 83-6, 83-7
import { RosterObserver } from "../chat/roster-observe"; // 83-7
import { fetchVerifiedChain } from "../crypto/identity-sync"; // 83-7
import { ed25519Fingerprint } from "../crypto/envelope"; // 83-7

// 83-6: local b64 decode for the server-pin backup seam.
function b64ToBytesApp(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
import { ModeBadge } from "./ModeBadge";
import {
  logout as logoutAPI,
  fetchMe,
  fetchAuthConfig,
  listMyInvites,
  createInvite as createInviteAPI,
  revokeInvite as revokeInviteAPI,
  startEmailChange as startEmailChangeAPI,
  ApiError,
} from "../auth/api";
import { lookupUser } from "../auth/users";
import { refreshDirectory, resetDisplayNames, useDisplayNames } from "../auth/display-names";
import { setAvatarFrame } from "../auth/avatar-frame-api"; // 115-6
import { setPersona } from "../auth/persona-api"; // 152-2
import { DemoStrip } from "./DemoStrip"; // 139-1

function classifyDevice(): "phone" | "tablet" | "desktop" {
  const ua = navigator.userAgent;
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return "phone";
  return "desktop";
}

// Convert wire types (with snake_case + epoch-millis numbers) to
// domain types (camelCase + Date). Centralized so component code
// works with a friendly shape.
function wireToChannel(w: ChannelSummaryWire): ChannelSummary {
  return {
    id: w.id,
    name: w.name,
    isDM: w.is_dm,
    // Phase 11b-2: surface MLS flag. SPA branches on this for
    // encrypted-send / decrypted-receive routing.
    createdBy: w.created_by,
    createdAt: new Date(w.created_at),
    memberIDs: w.member_ids ?? [],
    // phase 08c: members carries handles too; SPA prefers it
    members: (w.members ?? []).map((m) => ({
      userID: m.user_id,
      handle: m.handle ?? "",
    })),
    currentKeyVersion: w.current_key_version ?? 1,
    rotationPending: w.rotation_pending ?? false,
    governanceMode: w.governance_mode ?? "dictator",
    channelType: w.channel_type ?? "text", // 30-4
    groupName: w.group_name ?? "General", // 54-2
    shortName: w.short_name ?? "", // 106-3
    banner: normalizeBanner(w.banner), // 111-1/111-7
    lastSeq: w.last_seq ?? 0, // 33-1
    lastReadSeq: w.last_read_seq ?? 0, // 33-1
    // 62-3: activity metadata only -- the ciphertext body stays out of the
    // domain type (and the reducer); the list-ack handler stashes it in
    // zuckerCipherRef for the preview decrypt pass.
    lastMsgID: w.last_msg_id,
    lastMsgTS: w.last_msg_ts,
    lastMsgSeq: w.last_msg_seq,
    lastMsgSender: w.last_msg_sender_user_id,
    lastMsgDeleted: w.last_msg_deleted,
    expiresAt: w.expires_at, // 80-12
  };
}

// gov-2: map a wire proposal view into the client shape (RFC3339 -> Date).
function wireToProposal(w: ProposalViewWire): ProposalView {
  return {
    id: w.id,
    channelID: w.channel_id,
    type: w.type,
    targetID: w.target_id ?? "",
    payload: w.payload,
    createdBy: w.created_by,
    createdAt: new Date(w.created_at),
    expiresAt: new Date(w.expires_at),
    status: w.status,
    eligible: w.eligible,
    yes: w.yes,
    no: w.no,
    voted: w.voted,
    yourVote: w.your_vote ?? "",
  };
}

function wireToMessage(w: MessagePayload): Message {
  return {
    id: w.id,
    channelID: w.channel_id,
    seq: w.seq,
    sender: w.sender,
    // Phase 9.6i: server populates sender_user_id when possible.
    senderUserID: w.sender_user_id ?? "",
    // Phase 23d: carry the message-suite version so the receive path knows
    // whether to decrypt. Undefined for legacy plaintext rows.
    keyVersion: w.key_version,
    ts: new Date(w.ts),
    body: w.body,
    // Phase 10a: threading metadata. Undefined when omitted by older
    // servers or for non-thread messages.
    parentID: w.parent_id || undefined,
    threadID: w.thread_id || undefined,
    replyCount: w.reply_count ?? 0,
    // Phase 10d:
    lastReplySeq: w.last_reply_seq ?? 0,
    // Phase 10e: preview snippet from server (history fetches only;
    // live pushes don't carry these because each push IS a single
    // reply, not a thread-head summary -- the reducer's live-bump
    // branch fills the parent's preview from the reply's own body).
    lastReplySenderUserID: w.last_reply_sender_user_id || undefined,
    lastReplyBody: w.last_reply_body || undefined,
    lastReplyKeyVersion: w.last_reply_key_version ?? undefined,
    // Phase 26 (governance prereq): tombstone fields from history fetches.
    deleted: w.deleted || undefined,
    deletedBy: w.deleted_by || undefined,
    deletedAt: w.deleted_at ? new Date(w.deleted_at) : undefined,
    // att-2: attachments carried on the live push and on history pages.
    // Undefined when none.
    attachments:
      w.attachments && w.attachments.length > 0
        ? w.attachments.map(wireRefToRef)
        : undefined,
    // Idempotency key echoed back on the live push of a freshly-sent message.
    // The reducer uses it to replace the optimistic row instead of duplicating.
    clientMsgID: w.client_msg_id || undefined,
    // 42-3: our own thread cursor, riding along with the head row it decorates.
    // History fetches only; undefined on a live push.
    threadLastReadSeq: w.thread_last_read_seq,
    threadInvolved: w.thread_involved,
  };
}

// 42-7: wire -> domain for one inbox row. Bodies stay as they arrive
// (ciphertext) and are replaced by the decrypt pass; undefined means "not
// decrypted yet", so an absent body must NOT become an empty string here.
function wireToThreadInboxRow(w: ThreadInboxEntry): ThreadInboxRow {
  return {
    channelID: w.channel_id,
    threadID: w.thread_id,
    headSeq: w.head_seq,
    headTS: new Date(w.head_ts),
    headSenderUserID: w.head_sender_user_id || undefined,
    headKeyVersion: w.head_key_version,
    headDeleted: w.head_deleted || undefined,
    lastReplySeq: w.last_reply_seq,
    lastReplyTS: new Date(w.last_reply_ts),
    lastReplySenderUserID: w.last_reply_sender_user_id || undefined,
    lastReplyKeyVersion: w.last_reply_key_version,
    lastReplyDeleted: w.last_reply_deleted || undefined,
    replyCount: w.reply_count,
    lastReadSeq: w.last_read_seq,
    involved: w.involved,
    unreadAtFetch: w.last_reply_seq > w.last_read_seq,
  };
}

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const clientRef = useRef<WSClient | null>(null);
  // Phase 23d: per-channel encryption orchestration. Built once the identity
  // is ready; reads clientRef.current dynamically so it survives reconnects.
  const ccRef = useRef<ChannelCrypto | null>(null);
  const [ccReady, setCcReady] = useState(false);
  // att-2: receive-side attachment pipeline (decrypt/fetch/cache), bound to the
  // ChannelCrypto instance when it's built. Passed to MessageList for rendering.
  const attControllerRef = useRef<AttachmentController | null>(null);
  // Per-channel key status ("ready" | "waiting" | "plaintext") gating the composer.
  const [keyStatus, setKeyStatus] = useState<Record<string, ChannelKeyStatus>>({});
  // 83-5: ref mirror so the rotate-before-send gate reads the live value from
  // callbacks without re-creating them on every key-status change.
  const keyStatusRef = useRef(keyStatus);
  keyStatusRef.current = keyStatus;
  // Phase 23e: members-panel key-status (who has a wrapped key). Fetched via
  // ChannelCrypto when the panel opens; not reducer-owned.
  const [memberRecipients, setMemberRecipients] = useState<Set<string>>(new Set());
  const [membersLoading, setMembersLoading] = useState(false);
  // 80-12: the guest-link modal (creator of an ephemeral room only).
  const [guestInvitesOpen, setGuestInvitesOpen] = useState(false);
  // 148-4: A counter that tells the members panel to open with the friend
  // picker open. The header button adds 1. Other ways to open the panel, and
  // the panel close, set it to 0, so the picker starts closed.
  const [membersAddNonce, setMembersAddNonce] = useState(0);
  // 148-2: The temporary room that the owner is about to end. Not null while
  // the confirm dialog shows. The room leaves the UI through the "deleted"
  // channel event, not here.
  const [endRoom, setEndRoom] = useState<{ channelID: string; name: string } | null>(null);
  const [endRoomBusy, setEndRoomBusy] = useState(false);
  const [endRoomError, setEndRoomError] = useState<string | null>(null);
  // 149-3: The ring that this user started in a DM, or null. The status strip
  // above the chat of that DM shows it. See voice/dm-call.ts.
  const [outgoingRing, setOutgoingRing] = useState<OutgoingRing | null>(null);
  // 149-4: The ring that a friend started for this user, or null. The
  // incoming call card shows it. See voice/dm-call.ts.
  const [incomingRing, setIncomingRing] = useState<IncomingRing | null>(null);
  // 149-5: The DM whose call view is open on desktop, or null. The DM shows
  // its call view in place of its chat only while this user is in its call.
  // See showDMStage.
  const [dmStage, setDMStage] = useState<string | null>(null);
  // 130-3: The quick create of the sidebar for a temporary room. The ref is
  // true from the submit until the create ack. The ack then opens the guest
  // links.
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);
  const quickRoomPendingRef = useRef(false);
  // 80-14: THE countdown tick for ephemeral rooms. One timer for the whole
  // app; the badge components render from this value.
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  // Phase 24b: per-member verification info for the members panel. App stores
  // digestHex + generation (needed to persist a verification) alongside the
  // panel-facing { state, words, numeric }.
  const [memberVerify, setMemberVerify] = useState<
    // 82-2: edPub rides along so marking a peer verified can pin the actual
    // key, not just the digest of it.
    Record<string, MemberVerifyInfo & { digestHex?: string; generation?: number; edPub?: Uint8Array }>
  >({});
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [resharing, setResharing] = useState(false);
  const [rotating, setRotating] = useState(false);
  // 82-8: provenance of THIS device's copy of the active channel's key.
  const [keyProv, setKeyProv] = useState<KeyProvenance | null>(null);

  const isMobile = useIsMobile();
  // 151-13b: the compact title bar of the Windows app. FrameClaim in the header tells the shell that the header is on screen.
  // In the phone layout the claim is false, so the shell keeps its own title bar. The root attribute turns on the drag rules in theme.css.
  const desktopFrame = useDesktopFrame();
  const compactBar = compactBarShown(desktopFrame, isMobile);
  useEffect(() => {
    const root = document.documentElement;
    if (compactBar) root.setAttribute("data-win-frame", "compact");
    else root.removeAttribute("data-win-frame");
  }, [compactBar]);
  // 131-1: the room the session is in. The rail column exists while it is set.
  const railChannelID = useVoiceRoom();
  // 131-7: the rail column shows for the whole call on desktop, so the layout
  // does not shift between the room and a channel. On the room's own page the
  // rail draws its head and foot and no tiles, because the stage shows everyone.
  const railOn = !isMobile && railChannelID !== null;
  // 125-1: keep the shell's height in sync with the visual viewport on
  // mobile, so the iOS keyboard can't push the channel header off-screen.
  // A no-op on desktop; see web/src/viewport.ts.
  useKeyboardSafeShell(isMobile);
  // 83-6: the server-identity wall. Set when the server proves a key other
  // than the one this device pinned; blocks the whole app until the user
  // compares fingerprints and chooses to trust the new key (operator
  // rotation) or bails (a MITM toward home).
  const [serverPinWall, setServerPinWall] = useState<{
    seenFingerprint: string;
    pinnedFingerprint: string;
    seenPub: Uint8Array;
  } | null>(null);

  // 62-6: the unified conversation list is the home screen of the phone.
  // A row opens its conversation full-screen, and the header's back arrow
  // returns to the list. Desktop does not show the list. The screen that
  // shows is local UI state. The list stays mounted and hidden while a chat
  // shows (135-3). The browser history follows this state through
  // usePhoneHistory.
  // 135-1: the phone always has the chat list. No preference turns it off.
  const zuckerActive = isMobile;
  const [zuckerScreen, setZuckerScreen] = useState<"list" | "chat">("list");
  useEffect(() => {
    if (zuckerActive) {
      // A resize across the breakpoint to phone width lands on the list.
      setZuckerScreen("list");
    }
  }, [zuckerActive]);
  // A DM created from the friends panel auto-activates via the reducer's
  // dm_pending machinery; hand the navigation off to the chat screen when
  // that happens, or the user would land back on a list with the new DM
  // silently selected behind it.
  const prevDmPendingRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      zuckerActive &&
      prevDmPendingRef.current !== null &&
      state.dmPendingForUserID === null
    ) {
      setZuckerScreen("chat");
    }
    prevDmPendingRef.current = state.dmPendingForUserID;
  }, [state.dmPendingForUserID, zuckerActive]);
  // 65-9: open the chat that a banner or a push notification names. A thread
  // opens as from the inbox. A channel becomes active, and the unread mark
  // refreshes as in the phone list (64-8). On the phone this shows the chat
  // screen. A voice channel without a thread opens the call view.
  // openRefChannels holds the channels for the callback, because channelsRef
  // is declared later in this component.
  const openRefChannels = useRef(state.channels);
  openRefChannels.current = state.channels;
  // 87-6: the jump of a reminder banner. The function is set later in this
  // component, after onJumpReminder.
  const jumpReminderRef = useRef<((reminderID: string) => void) | null>(null);
  const openFromNotification = useCallback(
    (nav: { channelID?: string; threadID?: string; reminderID?: string }) => {
      // 143-2: a target replaces the place, also before the channel list arrives.
      placeCheckedRef.current = true;
      setPlace(null);
      if (nav.reminderID) {
        jumpReminderRef.current?.(nav.reminderID);
        return;
      }
      const id = nav.channelID;
      if (!id) return;
      if (nav.threadID) {
        dispatch({ kind: "open_thread_from_inbox", channelID: id, threadID: nav.threadID });
      } else {
        dispatch({ kind: "set_active_channel", channelID: id });
        dispatch({ kind: "unread_mark_refresh", channelID: id });
      }
      if (openRefChannels.current[id]?.channelType === "voice" && !nav.threadID) setCallView(id);
      else setZuckerScreen("chat");
    },
    [],
  );
  // 65-9: the target of a cold start. The worker opens "/?open=<channel>",
  // and this ref reads it once.
  const pendingOpenRef = useRef(
    typeof location === "undefined" ? null : parseOpenURL(location.search),
  );
  // 65-9: drop the query from the address at once. A reload or the history
  // stack of the phone then does not open the target again.
  useEffect(() => {
    if (pendingOpenRef.current) {
      history.replaceState(history.state, "", location.pathname + location.hash);
    }
  }, []);
  // 143-2: the place that the message list must restore, or null.
  const [place, setPlace] = useState<Place | null>(null);
  // A page load restores once, on the first channel list.
  const placeCheckedRef = useRef(false);
  // The place is kept only while the chat is on the phone screen.
  const placeShown =
    zuckerActive && zuckerScreen === "chat" && !state.parked && state.authStage === "authed";
  const placeCtxRef = useRef({ list: false, shown: placeShown, userID: "" });
  placeCtxRef.current = {
    list: zuckerActive && zuckerScreen === "list",
    shown: placeShown,
    userID: state.user?.id ?? "",
  };
  const placeWasShownRef = useRef(false);
  useEffect(() => {
    if (placeWasShownRef.current && !placeShown) {
      clearPlace();
      setPlace(null);
    }
    placeWasShownRef.current = placeShown;
  }, [placeShown]);
  useEffect(() => {
    if (place && place.channelID !== state.activeChannelID) setPlace(null);
  }, [place, state.activeChannelID]);
  const onPlaceDone = useCallback(() => setPlace(null), []);
  const restorePlace = (channels: readonly { id: string; channelType: string }[]) => {
    const { list, userID } = placeCtxRef.current;
    if (placeCheckedRef.current || userID === "") return;
    placeCheckedRef.current = true;
    // A notification or reminder target wins, and so does a screen that the user opened.
    if (!list || pendingOpenRef.current) return;
    const p = loadPlace(userID);
    if (!p) return;
    if (!placeOpens(channels.find((c) => c.id === p.channelID))) {
      clearPlace();
      return;
    }
    dispatch({ kind: "restore_place", channelID: p.channelID });
    setPlace(p);
    setZuckerScreen("chat");
  };
  // 65-9: wait until state holds the channel, then open the target once.
  // A reminder target has no channelID. The 87-8 effect that follows the
  // wake set opens it.
  useEffect(() => {
    const t = pendingOpenRef.current;
    if (!t?.channelID || !state.channels[t.channelID]) return;
    pendingOpenRef.current = null;
    openFromNotification(t);
  }, [state.channels, openFromNotification]);
  // The voice room this user is currently in (roster membership), for the
  // list's voice-dot suppression -- same countsAsUnread rule as the sidebar.
  const zuckerVoiceRoomID = useMemo(() => {
    const ownID = state.user?.id ?? null;
    if (ownID === null) return null;
    for (const [cid, roster] of Object.entries(state.voiceRosters)) {
      if (roster.some((p) => p.userID === ownID)) return cid;
    }
    return null;
  }, [state.voiceRosters, state.user]);
  // 95-2/95-4: occupancy per voice room, for the list's pinned "@ voice" row
  // and the occupant line under each live room. The rosters are already live
  // state (the sidebar draws its dots from them), so this is only a reshape --
  // plus the name resolution ZuckerList cannot do, since it never sees a
  // channel's member list.
  const zuckerVoiceOccupants = useMemo(
    () =>
      buildVoiceOccupants(
        state.voiceRosters,
        state.user?.id ?? null,
        (channelID, userID) =>
          state.channels[channelID]?.members.find((m) => m.userID === userID)
            ?.handle ||
          userID.slice(0, 8),
      ),
    [state.voiceRosters, state.user, state.channels],
  );
  // userID -> handle for preview sender labels: friends first, then every
  // channel's member roster (which carries handles since 08c).
  const zuckerHandles = useMemo(() => {
    const m: Record<string, string> = {};
    for (const ch of Object.values(state.channels)) {
      for (const mem of ch.members) if (mem.handle) m[mem.userID] = mem.handle;
    }
    for (const f of state.friends) if (f.handle) m[f.userID] = f.handle;
    return m;
  }, [state.channels, state.friends]);
  // 78-2: a channel's newest seq as it stands now. The summary's lastSeq is
  // only the seed the delivering frame carried (33-1); state.unread is what
  // is live. The hide watermark and the roster split both read it.
  const lastSeqOfChannel = useCallback(
    (ch: { id: string; lastSeq: number }) => state.unread[ch.id]?.lastSeq ?? ch.lastSeq,
    [state.unread],
  );
  // 114-1: the roster order's write path, in one place.
  //
  // Every roster write already ships the WHOLE roster object -- the server's
  // JSONB merge is shallow -- so this is where the phase's two rules live:
  // prune before sending, so stale ids can never accumulate in a blob the
  // server caps at 8 KiB, and check the marshalled size before sending, so
  // an order that would not fit answers with something to show instead of
  // being bounced silently. Returns null when the write went out.
  //
  // The live roster it prunes against is what actually renders: non-DM, non-
  // voice, and not hidden (78-1 takes a hidden channel off the roster, so it
  // is not in a group either).
  const liveRosterGroups = (current: ResolvedRosterPrefs): LiveGroup[] => {
    const list = state.channelOrder
      .map((id) => state.channels[id])
      .filter(
        (ch): ch is ChannelSummary =>
          !!ch && !ch.isDM && ch.channelType !== "voice",
      );
    const { visible } = splitHidden(list, current.hidden, lastSeqOfChannel);
    const byKey = new Map<string, string[]>();
    for (const ch of visible) {
      const key = effectiveGroup(ch, current.groupOverrides).toLowerCase();
      const ids = byKey.get(key);
      if (ids) ids.push(ch.id);
      else byKey.set(key, [ch.id]);
    }
    return [...byKey].map(([key, channelIDs]) => ({ key, channelIDs }));
  };
  const writeRosterOrder = (
    change: (current: ResolvedRosterPrefs) => ResolvedRosterPrefs,
  ): string | null => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return null;
    const next = change(selectRosterPrefs(state.prefs));
    // Prune against the roster AS THE CHANGE LEAVES IT, not as it stands: a
    // drag across into another group moves the channel and places it in one
    // write, and pruning against the old grouping would drop the placement
    // it just made.
    const patch = { roster: { ...next, ...pruneRosterOrder(next, liveRosterGroups(next)) } };
    if (!prefsPatchFits(patch)) return ROSTER_ORDER_FULL_HINT;
    c.send(TypePrefsSet, { patch });
    return null;
  };

  const zuckerRows = useMemo(() => {
    if (!zuckerActive) return [];
    return buildConversationList(
      state.channelOrder,
      state.channels,
      state.activity,
      state.unread,
      state.user?.id ?? null,
      zuckerVoiceRoomID,
      (ch) => {
        const full = state.channels[ch.id];
        if (!full) return ch.id;
        // 106-3: the list honours the same name style as the sidebar; DMs
        // keep rendering from the other member.
        if (full.isDM) return displayName(full, state.user?.id ?? null);
        return rosterLabel(full, selectRosterPrefs(state.prefs).nameStyle);
      },
      (userID) => zuckerHandles[userID] ?? userID.slice(-8),
      // 137-9: the phone filter finds a channel by its full and short name,
      // as the sidebar filter does. A DM filters on the name it shows.
      (ch) => {
        const full = state.channels[ch.id];
        return full && !full.isDM ? filterText(full) : undefined;
      },
    );
  }, [
    zuckerActive,
    state.channelOrder,
    state.channels,
    state.activity,
    state.unread,
    state.user,
    zuckerVoiceRoomID,
    zuckerHandles,
  ]);
  // 78-3: the conversation list honours the same hidden channels the
  // sidebar does -- the two views must not disagree about what your roster
  // is. Hiding is done from the sidebar's channel menu; here the hidden ones
  // sit behind the list's own "hidden" row.
  const zuckerSplit = useMemo(() => {
    const hidden = selectRosterPrefs(state.prefs).hidden;
    return splitHidden(
      zuckerRows,
      hidden,
      (row) => state.unread[row.id]?.lastSeq ?? state.channels[row.id]?.lastSeq ?? 0,
    );
  }, [zuckerRows, state.prefs, state.unread, state.channels]);
  // 64-1: the friends sublist behind the pinned row -- full roster with
  // presence, online first.
  const zuckerFriends = useMemo(
    () => (zuckerActive ? buildFriendList(state.friends, state.presence) : []),
    [zuckerActive, state.friends, state.presence],
  );
  // 64-3/64-12: swipe right in a conversation does what the Zuckermode back
  // button does. The conversation and the composer travel with the finger
  // together. The header stays because it is the same header on both
  // screens. The system back also ends here, through usePhoneHistory
  // (135-3).
  const backToList = useCallback(() => {
    // Un-park on the way out: the list is the home screen here, so "parked"
    // would otherwise linger invisibly behind it.
    if (state.parked) dispatch({ kind: "set_parked", parked: false });
    setZuckerScreen("list");
  }, [state.parked]);
  // 137-7: set when a completed swipe took the user back to the list. The
  // swipe already moved the chat off to the right and uncovered the list, so
  // a list slide-in after it would play the motion twice. The shell class
  // chalk-app--back-by-swipe turns that slide off.
  const [backBySwipe, setBackBySwipe] = useState(false);
  // 137-7: useSwipeBack calls this only when a swipe completes. A cancel, a
  // rescue, or a finger that interrupts the settle never calls it. The header
  // back button and the system back call backToList directly, so they slide.
  const swipeBackToList = useCallback(() => {
    setBackBySwipe(true);
    backToList();
  }, [backToList]);
  // 137-7: a new chat clears the mark, so the next back button press slides.
  useEffect(() => {
    if (zuckerScreen === "chat") setBackBySwipe(false);
  }, [zuckerScreen]);
  const chatSwipe = useSwipeBack(
    zuckerActive && zuckerScreen === "chat",
    swipeBackToList,
  );
  // 135-5: the room whose call view covers the phone screen, or null.
  const [callView, setCallView] = useState<string | null>(null);
  // 147-2: the footer slot that the phone list renders its bottom bar into. The slot
  // exists on the whole phone layout, but only the list screen fills it. See the footer.
  const [phoneDock, setPhoneDock] = useState<HTMLDivElement | null>(null);
  // 140-5a: the app draws the call view, also in the desktop layout of an iPad. 140-9a: false until the app answers, and false if it gives web calls.
  const nativeCallView = useNativeCalls();
  // 135-8: the list row whose sheet is open, or null.
  const [rowMenu, setRowMenu] = useState<string | null>(null);
  useEffect(() => {
    if (!zuckerActive) {
      if (!nativeCallView) setCallView(null);
      setRowMenu(null);
    }
  }, [zuckerActive, nativeCallView]);
  // A leave closes the call view of the room you left.
  const prevCallRoom = useRef<string | null>(railChannelID);
  useEffect(() => {
    if (prevCallRoom.current !== null && railChannelID === null) {
      const left = prevCallRoom.current;
      setCallView((v) => (v === left ? null : v));
    }
    // 140-5a: the desktop layout has no call view of its own, so a new call opens the native one.
    if (nativeCallView && !zuckerActive && railChannelID !== null && prevCallRoom.current !== railChannelID) {
      setCallView(railChannelID);
    }
    prevCallRoom.current = railChannelID;
  }, [railChannelID]);

  // 149-3: Effect 1 of 3 for the ring of the caller. At the expiry of the
  // ring, the state becomes "no answer", and `call_ring_cancel` tells the
  // devices of the friend to stop ringing. The server keeps no ring timer.
  useEffect(() => {
    if (outgoingRing?.phase !== "ringing") return;
    const ring = outgoingRing;
    const t = window.setTimeout(() => {
      setOutgoingRing((prev) => onRingTimeout(prev, Date.now()));
      void clientRef.current
        ?.request<CallRingRefPayload>(TypeCallRingCancel, {
          channel_id: ring.channelID,
          ring_id: ring.ringID,
        })
        .catch(() => {});
    }, Math.max(0, ring.expiresAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [outgoingRing]);

  // 149-3: Effect 2 of 3. When the ring ended, the caller
  // leaves the call if still in it, and the notice clears after
  // ENDED_NOTICE_MS. When the friend answered, the phone opens the call view.
  // Then the ring state clears.
  useEffect(() => {
    if (!outgoingRing) return;
    if (shouldLeaveCall(outgoingRing)) {
      if (railChannelID === outgoingRing.channelID) void voiceSession.leave();
      const t = window.setTimeout(() => setOutgoingRing(null), ENDED_NOTICE_MS);
      return () => window.clearTimeout(t);
    }
    if (outgoingRing.phase === "answered") {
      if (zuckerActive) setCallView(outgoingRing.channelID);
      setOutgoingRing(null);
    }
    return undefined;
  }, [outgoingRing]);

  // 149-3: Effect 3 of 3. If the caller leaves the call while it rings, the
  // ring is cancelled: the state clears and `call_ring_cancel` goes out.
  useEffect(() => {
    if (outgoingRing?.phase !== "ringing") return;
    if (railChannelID === outgoingRing.channelID) return;
    const ring = outgoingRing;
    setOutgoingRing(null);
    void clientRef.current
      ?.request<CallRingRefPayload>(TypeCallRingCancel, {
        channel_id: ring.channelID,
        ring_id: ring.ringID,
      })
      .catch(() => {});
  }, [railChannelID]);

  // 149-4: While a ring shows, play the ring sound at once and every
  // RING_REPEAT_MS. playCall stays silent if the master switch, the ring
  // toggle, or do-not-disturb is off, and it needs an unlocked audio context.
  // A page with no user gesture has locked audio, so the card shows with no
  // sound. At the expiry the effect clears the card.
  useEffect(() => {
    if (!incomingRing) return;
    const ring = incomingRing;
    notifySounds().playCall("ring");
    const repeat = window.setInterval(() => notifySounds().playCall("ring"), RING_REPEAT_MS);
    const expire = window.setTimeout(
      () => setIncomingRing((prev) => onIncomingTimeout(prev, Date.now())),
      Math.max(0, ring.expiresAt - Date.now()),
    );
    return () => {
      window.clearInterval(repeat);
      window.clearTimeout(expire);
    };
  }, [incomingRing]);

  // 149-4: Clear the card if this device is in the call of that DM. The
  // server leaves the joining connection out of the "answered" push. Without
  // this effect, the device that joined from its own call button keeps the card.
  useEffect(() => {
    if (incomingRing && railChannelID === incomingRing.channelID) setIncomingRing(null);
  }, [incomingRing, railChannelID]);
  // 135-3: each phone layer is one history entry with the same URL. The
  // hook pushes entries when a layer opens and goes back when the app closes
  // one. After a browser back, it calls onPop, and onPop closes the top
  // layers. The hook is off on desktop and off on the admin route.
  usePhoneHistory(
    zuckerActive && state.route === "chat" && state.user !== null,
    {
      screen: zuckerScreen,
      thread: state.openThread !== null,
      panel: state.openPanel !== null,
      call: callView !== null,
      menu: rowMenu !== null,
    },
    (steps) => {
      for (const step of steps) {
        if (step === "close-menu") setRowMenu(null);
        else if (step === "close-panel") dispatch({ kind: "close_panel" });
        else if (step === "close-call") setCallView(null);
        else if (step === "close-thread") dispatch({ kind: "close_thread" });
        else backToList();
      }
    },
  );

  // 33-4: sidebar width. The committed value lives in prefs (so it follows
  // the user to their other devices); sidebarDrag holds the in-flight width
  // during a drag so the column tracks the pointer without a prefs write per
  // frame. Null means "not dragging -- show the pref".
  const [sidebarDrag, setSidebarDrag] = useState<number | null>(null);
  const prefSidebarWidth = selectChatPrefs(state.prefs).sidebarWidth;
  const sidebarWidth = sidebarDrag ?? prefSidebarWidth;
  const commitSidebarWidth = useCallback(
    (w: number) => {
      setSidebarDrag(null);
      if (w === prefSidebarWidth) return;
      const c = clientRef.current;
      if (!c || !c.isOpen()) return;
      // Same read-modify-write as the other chat prefs: the server merges at
      // the top level only, so the whole chat object goes with each patch.
      const current = state.prefs?.chat ?? {};
      c.send(TypePrefsSet, { patch: { chat: { ...current, sidebarWidth: w } } });
    },
    [prefSidebarWidth, state.prefs],
  );
  // 91-1: composer height, the same shape as the sidebar width above --
  // committed value in prefs, in-flight value in local state so the footer
  // tracks the pointer without a prefs write per frame. 0 means auto.
  const [composerDrag, setComposerDrag] = useState<number | null>(null);
  const prefComposerHeight = selectChatPrefs(state.prefs).composerHeight;
  const composerHeight = composerDrag ?? prefComposerHeight;
  const commitComposerHeight = useCallback(
    (h: number) => {
      setComposerDrag(null);
      if (h === prefComposerHeight) return;
      const c = clientRef.current;
      if (!c || !c.isOpen()) return;
      const current = state.prefs?.chat ?? {};
      c.send(TypePrefsSet, { patch: { chat: { ...current, composerHeight: h } } });
    },
    [prefComposerHeight, state.prefs],
  );

  // 61-2: Ctrl/Cmd+K toggles message search. Deliberately NOT gated on
  // isTypingTarget -- reaching for search from the composer is the common
  // case, and the browser grabs this chord for its own UI if we don't
  // preventDefault. Bare "k" is untouched.
  useEffect(() => {
    if (!state.user || state.route !== "chat") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (state.openPanel === "search") dispatch({ kind: "close_panel" });
      else dispatch({ kind: "open_panel", panel: "search" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.user, state.route, state.openPanel]);

  // Phase 22c-3c: identity gate. After the WS welcomes us we know the
  // userID; check whether this device already has the user's encryption
  // identity stored. If not, IdentitySetupScreen runs (generate or enter
  // the decryption phrase) before the chat renders. "ready" = identity
  // present locally; "needs-setup" = render the screen; null = still
  // checking. The check re-runs if the userID changes (e.g. re-login as a
  // different user on this browser).
  // 48-4: "unsupported" = this browser lacks the WebCrypto curves the whole
  // E2E layer needs; render an honest dead-end instead of the setup screen.
  const [identityGate, setIdentityGate] =
    useState<"checking" | "ready" | "needs-setup" | "unsupported" | null>(null);
  // 31-9: local flag flipped when the migration wizard completes, so the
  // gate clears without a /me refetch (the server has committed the flip).
  const [authV2Done, setAuthV2Done] = useState(false);
  const identityCheckedForRef = useRef<string | null>(null);
  // att-4c: ensure /api/auth/config is loaded once we're authenticated, so
  // server feature flags (giphy_enabled) are available in the app. AuthGate
  // only fetches config on the login/register screens, so a session resumed
  // from a cookie would otherwise never have it and the GIF button would stay
  // hidden. Non-fatal on failure -- the button simply stays hidden.
  useEffect(() => {
    if (state.authStage !== "authed") return undefined;
    if (state.authConfig) return undefined;
    let cancelled = false;
    fetchAuthConfig()
      .then((config) => {
        if (!cancelled) dispatch({ kind: "auth_config_loaded", config });
      })
      .catch((err) => {
        console.error("post-login auth config fetch failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [state.authStage, state.authConfig]);

  useEffect(() => {
    const uid = state.user?.id;
    if (state.wsState !== "open" || !uid) return;
    if (identityCheckedForRef.current === uid) return;
    identityCheckedForRef.current = uid;
    setIdentityGate("checking");
    let cancelled = false;
    (async () => {
      // 48-4: probe the WebCrypto curves before anything identity-shaped.
      // Without this, an unsupported browser landed on the setup screen,
      // where a correct 24-word phrase then failed with a generic error --
      // indistinguishable, to the user, from having mistyped their phrase.
      if (!(await cryptoSupported())) {
        if (!cancelled) setIdentityGate("unsupported");
        return;
      }
      try {
        const existing = await loadIdentity(uid);
        if (cancelled) return;
        setIdentityGate(existing ? "ready" : "needs-setup");
      } catch (err) {
        console.error("identity gate: loadIdentity failed:", err);
        if (!cancelled) setIdentityGate("needs-setup");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state.wsState, state.user?.id]);

  // Phase 23d: construct the ChannelCrypto instance once the identity is
  // ready. Separate from the gate check so it also runs after first-time
  // setup (IdentitySetupScreen.onReady flips identityGate to "ready").
  useEffect(() => {
    if (identityGate !== "ready") return;
    const uid = state.user?.id;
    if (!uid || ccRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const id = await loadIdentity(uid);
        if (cancelled) return;
        if (!id) {
          // Fail-closed: without an identity in THIS browser we cannot build
          // the crypto, so nothing can be sent or read. Surface it loudly
          // rather than silently degrading -- complete identity setup here.
          console.error(
            "channel-crypto: no identity for",
            uid,
            "in this browser -- encryption unavailable; complete identity setup.",
          );
          return;
        }
        ccRef.current = new ChannelCrypto(
          { request: (t, p) => clientRef.current!.request(t, p) },
          {
            userID: uid,
            x25519Private: id.x25519Private,
            x25519Public: id.x25519Public,
            // 82-3: the Ed25519 pair signs outgoing wraps and recognises wraps
            // made by this user's other devices. Both come from the identity
            // record that was already loaded here.
            ed25519Private: id.ed25519Private,
            ed25519Public: id.ed25519Public,
          },
          {
            // 142-2: the member got no key, so the warning must not wait for a roster change.
            onIdentityRefused: (cid, userID) => {
              const handle = channelsRef.current[cid]?.members?.find((m) => m.userID === userID)?.handle;
              rosterObserver()
                .noteRefusal(cid, userID, handle)
                .then((notices) => {
                  if (notices) dispatch({ kind: "roster_notices_set", channelID: cid, notices });
                })
                .catch((err) => console.error("refusal notice failed:", err));
            },
          },
        );
        // att-2: bind the receive-side attachment pipeline to this crypto.
        attControllerRef.current = makeAttachmentController(ccRef.current);
        setCcReady(true);
      } catch (err) {
        console.error("channel-crypto: build failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [identityGate, state.user?.id]);

  // 82-6: hand the server's signed-wrap policy to the crypto. An effect on
  // both inputs because the races run both ways: the welcome can land before
  // the identity gate builds ChannelCrypto, and a reconnect can deliver a new
  // welcome after it. The setter latches, so replays and reorderings can only
  // tighten.
  useEffect(() => {
    if (ccReady && state.wrapSigRequired) ccRef.current?.setWrapSigRequired(true);
  }, [ccReady, state.wrapSigRequired]);

  // 50-6: cross-device sync of the notification rules, encrypted under a
  // key derived from the identity (rules-sync.ts). Started once the
  // identity is usable; until then the local cache serves.
  const rulesSyncRef = useRef<RulesSync | null>(null);
  const [rulesSyncReady, setRulesSyncReady] = useState(false);
  useEffect(() => {
    if (!ccReady) return;
    const uid = state.user?.id;
    if (!uid || rulesSyncRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const id = await loadIdentity(uid);
        if (!id || cancelled) return;
        const sync = new RulesSync();
        await sync.start(id.x25519Private, {
          send: (patch) => {
            const c = clientRef.current;
            if (c && c.isOpen()) c.send(TypePrefsSet, { patch });
          },
        });
        if (cancelled) {
          sync.stop();
          return;
        }
        rulesSyncRef.current = sync;
        setRulesSyncReady(true);
      } catch (err) {
        console.error("rules-sync: start failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ccReady, state.user?.id]);

  // Apply the server's blob whenever prefs land -- but only once they
  // HAVE landed: pushing local before the first prefs_get_ack could
  // clobber a newer blob written by another device.
  useEffect(() => {
    if (!rulesSyncReady || !state.prefsLoaded) return;
    void rulesSyncRef.current?.applyRemote(state.prefs.notify_rules_enc);
  }, [rulesSyncReady, state.prefsLoaded, state.prefs.notify_rules_enc]);

  // 66-3: the same two effects for the per-peer "mute for me" list. Separate
  // instances rather than one combined sync: two independent blobs under two
  // independent keys, so a corrupt one cannot take the other down with it.
  const peerAudioSyncRef = useRef<PeerAudioSync | null>(null);
  const [peerAudioSyncReady, setPeerAudioSyncReady] = useState(false);
  useEffect(() => {
    if (!ccReady) return;
    const uid = state.user?.id;
    if (!uid || peerAudioSyncRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const id = await loadIdentity(uid);
        if (!id || cancelled) return;
        const sync = new PeerAudioSync();
        await sync.start(id.x25519Private, {
          send: (patch) => {
            const c = clientRef.current;
            if (c && c.isOpen()) c.send(TypePrefsSet, { patch });
          },
        });
        if (cancelled) {
          sync.stop();
          return;
        }
        peerAudioSyncRef.current = sync;
        setPeerAudioSyncReady(true);
      } catch (err) {
        console.error("peer-audio-sync: start failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ccReady, state.user?.id]);

  useEffect(() => {
    if (!peerAudioSyncReady || !state.prefsLoaded) return;
    void peerAudioSyncRef.current?.applyRemote(state.prefs.voice_peer_audio_enc);
  }, [peerAudioSyncReady, state.prefsLoaded, state.prefs.voice_peer_audio_enc]);

  // 84-2: and again for the identity pins. Same two effects, same sealed-blob
  // transport -- but this one merges rather than overwrites, because a device
  // that just lost its IndexedDB holds no pins and must not publish that over
  // the set the other devices depend on. See crypto/pin-sync.ts.
  const pinSyncRef = useRef<PinSync | null>(null);
  const [pinSyncReady, setPinSyncReady] = useState(false);
  const [pinStatus, setPinStatus] = useState<PinSyncStatus | null>(null);
  useEffect(() => {
    if (!ccReady) return;
    const uid = state.user?.id;
    if (!uid || pinSyncRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const id = await loadIdentity(uid);
        if (!id || cancelled) return;
        const sync = new PinSync();
        await sync.start(
          id.x25519Private,
          id.ed25519Public,
          {
            send: (patch) => {
              const c = clientRef.current;
              if (c && c.isOpen()) c.send(TypePrefsSet, { patch });
            },
          },
          {
            list: listVerifications,
            save: saveVerification,
            subscribe: subscribeVerifications,
            // 83-6: the home-server pin rides the same sealed blob. Packed
            // as [pubB64, source, pinnedAtSecs]; a restored registration
            // pin overrides a fresh device's TOFU (chooseServerPin).
            loadServerPin: async () => {
              const rec = await loadServerPin(window.location.origin);
              return rec ? [rec.ed25519PubB64, rec.source, Math.floor(rec.pinnedAt / 1000)] : null;
            },
            saveServerPin: async (pin) => {
              const pub = b64ToBytesApp(pin[0]);
              const { serverFingerprint } = await import("../crypto/innerchan");
              await saveServerPin({
                origin: window.location.origin,
                ed25519PubB64: pin[0],
                fingerprint: await serverFingerprint(pub),
                source: pin[1],
                pinnedAt: pin[2] * 1000,
              });
            },
          },
          setPinStatus,
        );
        if (cancelled) {
          sync.stop();
          return;
        }
        pinSyncRef.current = sync;
        setPinSyncReady(true);
      } catch (err) {
        console.error("pin-sync: start failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ccReady, state.user?.id]);

  useEffect(() => {
    if (!pinSyncReady || !state.prefsLoaded) return;
    void pinSyncRef.current?.applyRemote(state.prefs.identity_pins_enc);
  }, [pinSyncReady, state.prefsLoaded, state.prefs.identity_pins_enc]);

  // 87-2: the reminders sync. The sealed blob `reminders_enc` and the local set
  // stay equal, in both directions through a merge, so a device with an empty set
  // never deletes anything on the server. Two differences from the pin sync
  // above. The send reports false on a closed socket, and the sync retries. The
  // cleanup stops the sync and clears the ref, so an account change in one page
  // load starts a new sync with the new identity. The local store is per user ID.
  const remindersSyncRef = useRef<RemindersSync | null>(null);
  const [remindersSyncReady, setRemindersSyncReady] = useState(false);
  // 87-5: true when the first merge with the server blob is complete, or 10 s
  // after the sync started if no blob came (offline). The firing sweep waits
  // for it, so it does not fire a reminder that another device already
  // snoozed or marked done.
  const [remindersSettled, setRemindersSettled] = useState(false);
  useEffect(() => {
    if (!ccReady) return;
    const uid = state.user?.id;
    if (!uid) return;
    let cancelled = false;
    void (async () => {
      try {
        const id = await loadIdentity(uid);
        if (!id || cancelled) return;
        const sync = new RemindersSync();
        await sync.start(
          id.x25519Private,
          {
            send: (patch) => {
              const c = clientRef.current;
              if (!c || !c.isOpen()) return false;
              c.send(TypePrefsSet, { patch });
              return true;
            },
          },
          {
            list: () => loadReminders(uid),
            save: (list) => saveReminders(uid, list),
            subscribe: (onChange) => subscribeReminders(uid, onChange),
          },
        );
        if (cancelled) {
          sync.stop();
          return;
        }
        remindersSyncRef.current = sync;
        setRemindersSyncReady(true);
      } catch (err) {
        console.error("reminders-sync: start failed:", err);
      }
    })();
    return () => {
      cancelled = true;
      remindersSyncRef.current?.stop();
      remindersSyncRef.current = null;
      setRemindersSyncReady(false);
      setRemindersSettled(false);
    };
  }, [ccReady, state.user?.id]);

  useEffect(() => {
    if (!remindersSyncReady || !state.prefsLoaded) return undefined;
    const sync = remindersSyncRef.current;
    if (!sync) return undefined;
    let cancelled = false;
    void sync
      .applyRemote(state.prefs.reminders_enc)
      .catch((err) => console.error("reminders-sync: merge failed:", err))
      .then(() => {
        if (!cancelled) setRemindersSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [remindersSyncReady, state.prefsLoaded, state.prefs.reminders_enc]);

  useEffect(() => {
    if (!remindersSyncReady) return undefined;
    const t = window.setTimeout(() => setRemindersSettled(true), 10_000);
    return () => window.clearTimeout(t);
  }, [remindersSyncReady]);

  // Phase 23d: ensure we hold a channel's key -- fetch+unwrap, or
  // creator-bootstrap a keyless channel, then auto-rewrap for members who lack
  // it. Records the status that gates the composer.
  //
  // 38-3: shared by the channel-open effect below and the key_available push,
  // which is what rescues a channel that settled as "waiting" because we asked
  // for the key before a holder had deposited our wrap.
  // 83-7 (D.6): the roster observer. One instance for the session; its deps
  // read through refs so construction cost is one closure. resolveFp prefers
  // the pinned key (an idb read); an unpinned member costs one identity
  // fetch per session; our own fingerprint is computed from our own
  // identity, never from a pin record.
  const rosterObserverRef = useRef<RosterObserver | null>(null);
  const rosterFpFetchedRef = useRef<Set<string>>(new Set());
  const ownFpHexRef = useRef<string | null>(null);
  function rosterObserver(): RosterObserver {
    if (!rosterObserverRef.current) {
      rosterObserverRef.current = new RosterObserver({
        resolveFp: async (uid) => {
          try {
            if (uid === userRef.current?.id) {
              if (!ownFpHexRef.current) {
                const id = await loadIdentity(uid);
                if (!id) return "";
                ownFpHexRef.current = bytesToHex(await ed25519Fingerprint(id.ed25519Public));
              }
              return ownFpHexRef.current;
            }
            let rec = await loadVerification(uid);
            if (!rec?.ed25519PubB64 && !rosterFpFetchedRef.current.has(uid)) {
              rosterFpFetchedRef.current.add(uid);
              const c = clientRef.current;
              if (c && c.isOpen()) {
                await fetchTrustedIdentity({ request: (t, pl) => c.request(t, pl) }, uid).catch(() => null);
                rec = await loadVerification(uid);
              }
            }
            if (!rec?.ed25519PubB64) return "";
            return bytesToHex(await ed25519Fingerprint(b64ToBytesApp(rec.ed25519PubB64)));
          } catch {
            return "";
          }
        },
        chainFor: async (uid) => {
          const c = clientRef.current;
          if (!c || !c.isOpen()) return [];
          return fetchVerifiedChain({ request: (t, pl) => c.request(t, pl) }, uid);
        },
        load: loadObservedRoster,
        save: saveObservedRoster,
      });
    }
    return rosterObserverRef.current;
  }

  // observeRosterFor runs the D.6 diff for one channel and surfaces its
  // notices. EVERY wrap path awaits it first -- the frozen ordering: the
  // observer persists the diff before resolving, so the record precedes the
  // key in every interleaving. Failures never block the wrap (observation is
  // detection; a broken idb must not take messaging down) but are loud.
  const observeRosterFor = useCallback(async (cid: string, memberIDs?: string[]) => {
    try {
      const ch = channelsRef.current[cid];
      const members = memberIDs ?? ch?.memberIDs;
      if (!members || members.length === 0) return;
      const handles = new Map((ch?.members ?? []).map((m) => [m.userID, m.handle]));
      const notices = await rosterObserver().observe(cid, members, handles);
      dispatch({ kind: "roster_notices_set", channelID: cid, notices });
    } catch (err) {
      console.error("roster observation failed:", err);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismissRosterNotices = useCallback(async (cid: string) => {
    dispatch({ kind: "roster_notices_dismissed", channelID: cid });
    try {
      await rosterObserver().dismiss(cid);
    } catch (err) {
      console.error("dismiss roster notices failed:", err);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureKeyFor = useCallback(async (cid: string) => {
    const cc = ccRef.current;
    const ch = channelsRef.current[cid];
    // No row yet (a key_available that overtook the channel_added render) is
    // safe to drop: the wrap is already stored, so the ensure that follows the
    // channel landing in state finds it.
    if (!cc || !ch) return;
    try {
      // Phase 25: tell ChannelCrypto the channel's current key version (from
      // the server) before ensuring the key, so new sends encrypt under it.
      cc.setCurrentKeyVersion(cid, ch.currentKeyVersion);
      // 83-7: the frozen ordering -- diff and persist the observed roster
      // BEFORE ensureChannelKey may auto-reshare wraps to it.
      await observeRosterFor(cid, ch.memberIDs);
      const status = await cc.ensureChannelKey(cid, ch.memberIDs, ch.createdBy);
      setKeyStatus((s) => ({ ...s, [cid]: status }));
      // Phase 23g backstop: if the key is ready and we already have history for
      // this channel, some messages may have rendered as the "key not available"
      // placeholder before the key arrived. Re-fetch the history once so those
      // bodies re-decrypt in place (no reload). This is also what pulls messages
      // missed while offline into the active channel after a reconnect.
      if (status === "ready" && historyLoadedRef.current[cid]) {
        historyRequestedRef.current.delete(cid);
        const c = clientRef.current;
        if (c && c.isOpen()) {
          c.send<FetchHistoryPayload>(TypeFetchHistory, { channel_id: cid, limit: HISTORY_PAGE_SIZE });
        }
      }
    } catch (err) {
      console.error("ensureChannelKey failed:", err);
    }
  }, [observeRosterFor]);

  // When a channel becomes active (and on membership changes), ensure its key.
  useEffect(() => {
    const cid = state.activeChannelID;
    if (!cid || state.wsState !== "open" || !ccReady) return;
    if (!state.channels[cid]) return;
    void ensureKeyFor(cid);
  }, [state.activeChannelID, state.wsState, state.channels, ccReady, ensureKeyFor]);

  // 112-3: ask a channel for its profile pictures when it becomes the one on
  // screen. Once per channel per connection: the listing is a small answer,
  // pushes keep it current afterwards, and a reconnect re-lists because the
  // ref is cleared with the socket.
  const avatarsAskedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const cid = state.activeChannelID;
    const c = clientRef.current;
    if (!cid || !c || !c.isOpen()) return;
    if (avatarsAskedRef.current.has(cid)) return;
    avatarsAskedRef.current.add(cid);
    c.send<ListAvatarsPayload>(TypeListAvatars, { channel_id: cid }, "lsav-" + Date.now());
  }, [state.activeChannelID, state.wsState]);

  // att-2: backfill attachment refs for the active channel via the window list
  // query, merged onto matching messages by id. History pages now carry their
  // refs server-side (which is what fixed images older than the window never
  // rendering), so this is a redundant backstop -- candidate for removal along
  // with GET /api/attachments and CHALK_ATTACH_FETCH_WINDOW_HOURS.
  useEffect(() => {
    const cid = state.activeChannelID;
    if (!cid || !ccReady || !state.historyLoaded[cid]) return;
    let cancelled = false;
    (async () => {
      try {
        const wire = await listAttachments(cid);
        if (cancelled || wire.length === 0) return;
        const byMessageID: Record<string, AttachmentRef[]> = {};
        for (const w of wire) {
          if (!w.message_id) continue; // still 'uploading' / unlinked
          (byMessageID[w.message_id] ??= []).push(wireRefToRef(w));
        }
        if (Object.keys(byMessageID).length > 0) {
          dispatch({ kind: "attachments_merged", channelID: cid, byMessageID });
        }
      } catch (err) {
        console.error("attachment backfill failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state.activeChannelID, state.historyLoaded, ccReady]);

  // 37-5: backfill reactions for the active channel, on the same trigger and
  // for the same reason as attachments -- history fetches don't carry them, so
  // without this a channel you just opened shows no reactions until someone
  // reacts again. Asks only for the message ids actually loaded, so the batch
  // is bounded by the history window rather than by channel size.
  useEffect(() => {
    const cid = state.activeChannelID;
    const c = clientRef.current;
    if (!cid || !ccReady || !state.historyLoaded[cid] || !c || !c.isOpen()) return;
    const ids = (state.messages[cid] ?? []).map((m) => m.id).filter((id) => !id.startsWith("local-"));
    if (ids.length === 0) return;
    c.send(TypeFetchReactions, { channel_id: cid, message_ids: ids });
    // Deliberately NOT keyed on state.messages: that changes on every new
    // message, and re-fetching the whole window per message would be absurd.
    // Live changes arrive as reaction_update pushes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.activeChannelID, state.historyLoaded, ccReady]);

  // Phase 23e: when the members panel opens, fetch which members currently
  // have a wrapped key (the per-member "has key" vs "waiting" status).
  const refreshMemberKeyStatus = useCallback(async () => {
    const cid = state.activeChannelID;
    if (!cid || !ccRef.current) return;
    setMembersLoading(true);
    try {
      const recips = await ccRef.current.keyRecipients(cid);
      setMemberRecipients(recips);
      // 82-8: where our own copy of the key came from, for the panel's
      // provenance line. Offline; it reads what adoption already recorded.
      setKeyProv(await ccRef.current.keyProvenance(cid));
    } catch (err) {
      console.error("keyRecipients failed:", err);
    } finally {
      setMembersLoading(false);
    }
  }, [state.activeChannelID]);

  useEffect(() => {
    if (state.openPanel !== "members") return;
    void refreshMemberKeyStatus();
  }, [state.openPanel, refreshMemberKeyStatus]);

  // Phase 24b: when the members panel opens, compute each member's safety
  // number + verification state. Needs my own Ed25519 key (loadIdentity) and
  // each peer's verified Ed25519 key (fetchIdentity over the WS).
  const refreshVerification = useCallback(async () => {
    const cid = state.activeChannelID;
    const ch = cid ? state.channels[cid] : undefined;
    const myID = state.user?.id ?? null;
    if (!cid || !ch || !myID) return;
    setVerifyLoading(true);
    try {
      const me = await loadIdentity(myID);
      if (!me) {
        setVerifyLoading(false);
        return;
      }
      const transport: IdentityTransport = {
        request: (t, p) => clientRef.current!.request(t, p),
      };
      const out: Record<
        string,
        MemberVerifyInfo & { digestHex?: string; generation?: number; edPub?: Uint8Array }
      > = {};
      for (const m of ch.members ?? []) {
        if (m.userID === myID) continue;
        // 82-2: opening this panel is a deliberate act, so it is the right
        // moment to establish a TOFU pin. fetchTrustedIdentity writes it on
        // first sight and reports "changed" if the server has since swapped
        // the key out from under an existing one.
        const seen = await fetchTrustedIdentity(transport, m.userID);
        if (!seen) {
          out[m.userID] = { state: "no_identity" };
          continue;
        }
        const peer = seen.identity;
        const sn = await computeSafetyNumber(me.ed25519Public, peer.ed25519Public);
        const stored = await loadVerification(m.userID);
        out[m.userID] = {
          // 82-8: memberTrust, not verificationState, because a TOFU record
          // has an empty digest and the old call read that as "changed" --
          // which showed "key changed" for every peer on first sight.
          state: memberTrust(seen.pin, digestToHex(sn.digest), stored),
          words: sn.words,
          numeric: sn.numeric,
          digestHex: digestToHex(sn.digest),
          generation: peer.generation,
          edPub: peer.ed25519Public,
        };
      }
      setMemberVerify(out);
    } catch (err) {
      console.error("verification refresh failed:", err);
    } finally {
      setVerifyLoading(false);
    }
  }, [state.activeChannelID, state.channels, state.user]);

  useEffect(() => {
    if (state.openPanel !== "members") return;
    void refreshVerification();
  }, [state.openPanel, refreshVerification]);

  const onMarkVerified = useCallback(
    async (userID: string) => {
      const v = memberVerify[userID];
      if (!v || !v.digestHex || v.generation == null || !v.edPub) return;
      try {
        // 82-2: this both records the out-of-band comparison AND pins the key,
        // so an in-person check is a strictly stronger version of the same
        // record TOFU writes -- not a parallel one that the crypto path can't
        // see. Accepting here is also how a user resolves a "changed" peer.
        await markManuallyVerified(userID, v.edPub, v.digestHex, v.generation);
        setMemberVerify((prev) => ({
          ...prev,
          [userID]: { ...prev[userID], state: "verified" },
        }));
        // 142-2: the member was possibly left out of a key while unconfirmed.
        // reshareKey does nothing in a channel whose key this device lacks.
        for (const ch of Object.values(channelsRef.current)) {
          if (!ch.memberIDs.includes(userID) || !ccRef.current) continue;
          await observeRosterFor(ch.id, ch.memberIDs);
          await ccRef.current.reshareKey(ch.id, ch.memberIDs);
        }
        await refreshMemberKeyStatus();
      } catch (err) {
        console.error("saveVerification failed:", err);
      }
    },
    [memberVerify, observeRosterFor, refreshMemberKeyStatus],
  );

  const onReshareKey = useCallback(async () => {
    const cid = state.activeChannelID;
    const ch = cid ? state.channels[cid] : undefined;
    if (!cid || !ch || !ccRef.current) return;
    setResharing(true);
    try {
      await observeRosterFor(cid, ch.memberIDs); // 83-7: record before key
      await ccRef.current.reshareKey(cid, ch.memberIDs);
      await refreshMemberKeyStatus();
    } catch (err) {
      console.error("reshareKey failed:", err);
    } finally {
      setResharing(false);
    }
  }, [state.activeChannelID, state.channels, refreshMemberKeyStatus]);

  // Phase 25-2 / removal: rotate a channel's key. Mint+wrap the new version for
  // the given members (ChannelCrypto), then commit the version bump on the
  // server. Shared by the manual rotate button, the rotate_needed push, and the
  // rotation_pending catch-up. Only the owner (key holder) can actually rotate.
  // 83-5: the rotation is ATOMIC and any member may perform it -- the
  // first-responder pattern. Every member's signed wrap travels in one
  // request and the server commits them with the version bump in one
  // transaction, so two responders can never produce a mixed key generation:
  // one wins, the other learns the current version and fetches the winner's
  // wrap. The creator-only, upload-then-bump flow is gone.
  const rotateChannelKeyFor = useCallback(
    async (cid: string, members: string[], currentVersion: number): Promise<boolean> => {
      if (!ccRef.current || !clientRef.current) return false;
      // In-flight guard: a second concurrent rotation from this device would
      // only lose the race.
      if (rotatingChannelsRef.current.has(cid)) return false;
      rotatingChannelsRef.current.add(cid);
      try {
        // 83-7: a rotation wraps the whole roster -- the observed diff is
        // persisted and surfaced first, same frozen ordering as a reshare.
        await observeRosterFor(cid, members);
        const res = await ccRef.current.rotateChannelKeyAtomic(cid, members, currentVersion);
        if (res.kind === "failed") return false;
        const ch = channelsRef.current[cid];
        if (res.kind === "stale") {
          // Someone else rotated first. Adopt their version and pull our
          // wrap through the normal path; the key_rotated push does the same.
          if (res.current !== null) {
            dispatch({ kind: "channel_key_version_updated", channelID: cid, currentKeyVersion: res.current });
          }
          if (ch) {
            const status = await ccRef.current.ensureChannelKey(cid, ch.memberIDs, ch.createdBy);
            setKeyStatus((s) => ({ ...s, [cid]: status }));
          }
          return true;
        }
        dispatch({ kind: "channel_key_version_updated", channelID: cid, currentKeyVersion: res.version });
        return true;
      } finally {
        rotatingChannelsRef.current.delete(cid);
      }
    },
    [observeRosterFor],
  );

  // 83-5: the send gate's client half. Called before signing any new content
  // for a channel: if a membership shrink is unrotated, rotate first so the
  // content is sealed under a key the removed member never held. Returns
  // false only when rotation was needed and could not be done.
  const rotateIfDue = useCallback(
    async (cid: string): Promise<boolean> => {
      const ch = channelsRef.current[cid];
      if (!ch || !ch.rotationPending) return true;
      if (keyStatusRef.current[cid] !== "ready") return false; // cannot rotate without the key
      return rotateChannelKeyFor(cid, ch.memberIDs, ch.currentKeyVersion);
    },
    [rotateChannelKeyFor],
  );

  const onRotateKey = useCallback(async () => {
    const cid = state.activeChannelID;
    const ch = cid ? state.channels[cid] : undefined;
    if (!cid || !ch) return;
    setRotating(true);
    try {
      await rotateChannelKeyFor(cid, ch.memberIDs, ch.currentKeyVersion);
      await refreshMemberKeyStatus();
    } catch (err) {
      console.error("rotateChannelKey failed:", err);
    } finally {
      setRotating(false);
    }
  }, [state.activeChannelID, state.channels, rotateChannelKeyFor, refreshMemberKeyStatus]);

  // Member removal: remove a member (owner removes others; anyone removes self
  // = leave). The server flags rotation_pending + prompts the owner to rotate.
  const onRemoveMember = useCallback(
    async (targetID: string) => {
      const cid = state.activeChannelID;
      if (!cid || !clientRef.current) return;
      try {
        await removeMember(
          { request: (t, p) => clientRef.current!.request(t, p) },
          cid,
          targetID,
        );
        dispatch({ kind: "channel_member_removed", channelID: cid, userID: targetID });
        rosterObserver().expectChange(cid, "rm", targetID); // 83-7: we did this
        dispatch({ kind: "channel_rotation_pending_set", channelID: cid, pending: true });
        await refreshMemberKeyStatus();
      } catch (err) {
        console.error("removeMember failed:", err);
      }
    },
    [state.activeChannelID, refreshMemberKeyStatus],
  );

  // Add-member: invite a member (any member may add). The server adds them and
  // pushes member_added to everyone; a key holder reshares the current key so
  // the newcomer can read from now forward (handled in the event branch below).
  const onAddMember = useCallback(
    async (targetID: string, handle: string) => {
      const cid = state.activeChannelID;
      if (!cid || !clientRef.current) return;
      try {
        await addMember(
          { request: (t, p) => clientRef.current!.request(t, p) },
          cid,
          targetID,
        );
        dispatch({ kind: "channel_member_added", channelID: cid, userID: targetID, handle });
        // 83-7: this addition is event-sourced (we made it); the observed
        // diff stays quiet about it, but still persists the new baseline
        // BEFORE the reshare wraps to it.
        rosterObserver().expectChange(cid, "add", targetID);
        if (ccRef.current) {
          const ch = state.channels[cid];
          const members = ch ? [...ch.memberIDs, targetID] : [targetID];
          await observeRosterFor(cid, members);
          await ccRef.current.reshareKey(cid, members);
        }
        await refreshMemberKeyStatus();
      } catch (err) {
        console.error("addMember failed:", err);
      }
    },
    [state.activeChannelID, state.channels, refreshMemberKeyStatus],
  );

  // gov-2: governance send-paths. Acks are awaited so the panel can surface
  // errors; the live state (mode, tallies, resolution) arrives via
  // governance_event pushes that the reducer folds in.
  const onGovListProposals = useCallback(async () => {
    const cid = state.activeChannelID;
    if (!cid || !clientRef.current) return;
    try {
      const ack = await clientRef.current.request<GovListPayload, GovListAckPayload>(
        TypeGovList,
        { channel_id: cid, include_resolved: false },
      );
      dispatch({
        kind: "proposals_loaded",
        channelID: cid,
        proposals: (ack.proposals ?? []).map(wireToProposal),
      });
    } catch (err) {
      console.error("gov list proposals failed:", err);
    }
  }, [state.activeChannelID]);

  const onGovSetMode = useCallback(
    async (mode: string) => {
      const cid = state.activeChannelID;
      if (!cid || !clientRef.current) return;
      await clientRef.current.request(TypeGovSetMode, { channel_id: cid, mode });
    },
    [state.activeChannelID],
  );

  const onGovProposeDictator = useCallback(async () => {
    const cid = state.activeChannelID;
    if (!cid || !clientRef.current) return;
    await clientRef.current.request(TypeGovPropose, {
      channel_id: cid,
      type: "set_mode",
      payload: { mode: "dictator" },
    });
  }, [state.activeChannelID]);

  const onGovPropose = useCallback(
    async (type: string, targetID: string) => {
      const cid = state.activeChannelID;
      if (!cid || !clientRef.current) return;
      await clientRef.current.request(TypeGovPropose, {
        channel_id: cid,
        type,
        target_id: targetID,
      });
    },
    [state.activeChannelID],
  );

  const onGovVote = useCallback(async (proposalID: string, vote: "yes" | "no") => {
    if (!clientRef.current) return;
    await clientRef.current.request(TypeGovVote, { proposal_id: proposalID, vote });
  }, []);

  const onGovCancel = useCallback(async (proposalID: string) => {
    if (!clientRef.current) return;
    await clientRef.current.request(TypeGovCancel, { proposal_id: proposalID });
  }, []);

  // gov-2: refresh the channel's proposals whenever the governance panel opens.
  useEffect(() => {
    if (state.openPanel !== "governance") return;
    void onGovListProposals();
  }, [state.openPanel, onGovListProposals]);

  // Phase 26 (governance prereq): message deletion. The row menu in
  // MessageList stages a message here; the ConfirmModal confirms, then we fire
  // delete_message. The server scrubs the body and pushes message_deleted to
  // every member (including us), and the reducer tombstones the row. We do NOT
  // optimistically tombstone: the round-trip is fast and waiting for the
  // authoritative push keeps all clients in lockstep.
  //
  // 35-3/35-4: what a delete MEANS depends on the channel, so the modal and
  // the confirm handler both branch on deleteMode:
  //   "own"        -- DM. You may delete your own message and nothing else
  //                   (mirrored server-side), so one confirm is enough.
  //   "unilateral" -- group in dictator mode. The owner erases someone else's
  //                   words for everyone, with no recourse: confirmed twice.
  //   "proposal"   -- group in democratic mode. Any member may ask, but the
  //                   channel decides -- the action opens a delete_message
  //                   proposal and the message stays until the vote passes.
  const [pendingDelete, setPendingDelete] = useState<Message | null>(null);
  // Which step of the two-step "unilateral" confirmation we're on. Reset
  // whenever a message is staged.
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  // att-4b: Giphy consent modal. Opened from the settings toggle when the
  // user moves to enable Giphy from unset/disabled; confirming sends the
  // prefs_set. (att-4c reuses this same modal from the composer button and
  // the first received Giphy message.)
  const [giphyConsentOpen, setGiphyConsentOpen] = useState(false);
  // 44-3: mic settings dialog. App-level because two places open it -- the ⚙
  // in the footer's voice cluster and the profile panel's signpost.
  const [micSettingsOpen, setMicSettingsOpen] = useState(false);
  const sendGiphyPref = useCallback((v: "enabled" | "disabled") => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    // giphy is a flat top-level pref (like theme), so a single-key patch is
    // safe under the server's shallow JSONB merge.
    c.send(TypePrefsSet, { patch: { giphy: v } });
  }, []);
  // 57-3: link-preview consent, same shape as Giphy's. Opened from the
  // composer's "enable previews" affordance (and later the settings toggle);
  // confirming patches the flat pref, which flips the composer to generating.
  const [linkPreviewConsentOpen, setLinkPreviewConsentOpen] = useState(false);
  const sendLinkPreviewPref = useCallback((v: "enabled" | "disabled") => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    c.send(TypePrefsSet, { patch: { linkpreview: v } });
  }, []);
  // Memoized so the composer's debounce effect doesn't see a fresh array
  // every App render.
  const linkPreviewDomains = useMemo(
    () =>
      effectiveLinkPreviewDomains(state.authConfig?.linkpreview_domains, state.prefs),
    [state.authConfig, state.prefs],
  );
  const [deleteBusy, setDeleteBusy] = useState(false);

  const deleteChannel = state.activeChannelID
    ? state.channels[state.activeChannelID]
    : undefined;
  const deleteActionOf = useCallback(
    (m: Message) => deleteActionFor(deleteChannel, m.senderUserID, state.user?.id),
    [deleteChannel, state.user?.id],
  );
  // What the staged message would cost to delete. Drives the modal copy and
  // whether the confirm takes one step or two.
  const deleteAction = pendingDelete ? deleteActionOf(pendingDelete) : "none";

  const onDeleteMessage = useCallback((m: Message) => {
    setPendingDelete(m);
    setDeleteStep(1);
  }, []);

  // ---- 87-3: setting a reminder, and the teardown --------------------------
  //
  // The reminder set of the signed-in user. The local store is the source:
  // the subscribe effect reads it again after each change, whether this tab or
  // the sync (87-2) made the change.
  const remindersUID = state.user?.id ?? null;
  const [reminders, setReminders] = useState<Reminder[]>([]);
  useEffect(() => {
    if (!remindersUID) {
      setReminders([]);
      return undefined;
    }
    setReminders(loadReminders(remindersUID));
    return subscribeReminders(remindersUID, () => setReminders(loadReminders(remindersUID)));
  }, [remindersUID]);

  // The pending reminder of each message of the active channel, for the clock
  // marks on the rows.
  const pendingReminders = useMemo(
    () => pendingFor(reminders, state.activeChannelID ?? ""),
    [reminders, state.activeChannelID],
  );

  // The message that the modal sets a reminder on. Null means the modal is
  // closed. The error text is the cap message, and it keeps the modal open.
  const [remindTarget, setRemindTarget] = useState<Message | null>(null);
  const [remindError, setRemindError] = useState<string | null>(null);
  const onRemindMessage = useCallback((m: Message) => {
    setRemindError(null);
    setRemindTarget(m);
  }, []);
  const closeRemind = useCallback(() => {
    setRemindTarget(null);
    setRemindError(null);
  }, []);

  // 162-2: the message that the report dialog is about. Null means the dialog
  // is closed. The text is what "copy" copies, so a gif or a snippet shares the
  // same text. The reporter shares it only by choice, in the dialog.
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const onReportMessage = useCallback((m: Message, senderLabel: string) => {
    setReportTarget({ channelID: m.channelID, id: m.id, ts: m.ts, senderLabel, text: clipboardText(m.body) });
  }, []);
  const closeReport = useCallback(() => setReportTarget(null), []);

  const [blockTarget, setBlockTarget] = useState<{ userID: string; label: string } | null>(null);
  const onBlockUser = useCallback((userID: string, label: string) => setBlockTarget({ userID, label }), []);
  const blockedUserIDs = useMemo(() => new Set(state.blocked.map((b) => b.userID)), [state.blocked]);
  // 163-3: the notification bus subscription lives across renders and reads the current set here.
  const blockedRef = useRef<ReadonlySet<string>>(blockedUserIDs);
  blockedRef.current = blockedUserIDs;
  const [dmRefused, setDmRefused] = useState<Record<string, true>>({});
  // The modal gives a due time that it has checked. The set is read from the
  // store here and not from state, so a change that the sync just made is not
  // lost.
  const onSetReminder = useCallback(
    (dueAt: number) => {
      const m = remindTarget;
      if (!remindersUID || !m) return;
      const next = addReminder(
        loadReminders(remindersUID),
        {
          id: crypto.randomUUID(),
          channelID: m.channelID,
          messageID: m.id,
          messageTS: m.ts.getTime(),
          seq: m.seq,
          dueAt,
          preview: messageText(m.body),
        },
        Date.now(),
      );
      if (!next) {
        setRemindError(`${REMINDER_MAX} reminders is the limit — clear a few.`);
        return;
      }
      saveReminders(remindersUID, next);
      closeRemind();
    },
    [remindTarget, remindersUID, closeRemind],
  );
  // 87-4: the counts and the rows of the Reminders panel. remindersActive is the
  // count of reminders that are not done. It feeds the count of the sidebar row
  // and the show condition of the phone head button. remindersFired feeds the
  // dots and the tab badge.
  const remindersActive = useMemo(() => activeCount(reminders), [reminders]);
  const remindersFired = useMemo(() => firedCount(reminders), [reminders]);
  const reminderRows = useMemo(() => panelRows(reminders), [reminders]);
  const openReminders = useCallback(() => dispatch({ kind: "open_panel", panel: "reminders" }), []);
  // 87-5: the firing sweep. It sets `firedAt` on each due reminder and saves,
  // and the save uploads through the sync. It runs when the set changes, when
  // the timer of the earliest pending reminder ends, and when the tab becomes
  // visible, because a timer in a hidden or sleeping tab can run late. The
  // first run after load fires each reminder that became due while chalk was
  // closed.
  useEffect(() => {
    if (!remindersUID || !remindersSettled) return undefined;
    let timer: number | undefined;
    const sweep = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const list = loadReminders(remindersUID);
      const due = dueNow(list, now);
      const fired = fireDue(list, now);
      if (fired) saveReminders(remindersUID, fired);
      // 87-6: one notify event for each reminder that this sweep fired. The
      // rules decide the sound, the banner, and the blink.
      for (const r of due) {
        publishNotifyEvent({
          type: "reminder",
          channelID: r.channelID,
          channelName: openRefChannels.current[r.channelID]?.name || undefined,
          preview: r.preview,
          reminderID: r.id,
        });
      }
      const delay = nextSweepDelay(fired ?? list, now);
      if (delay !== null) timer = window.setTimeout(sweep, delay);
    };
    const onVisible = () => {
      if (!document.hidden) sweep();
    };
    sweep();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [remindersUID, remindersSettled, reminders]);
  // 87-7: the wake set. The server holds the ID and the due time of each
  // pending reminder, so it can send a push while chalk is closed (87-8). The
  // page sends the full set after each welcome, after each change of the set,
  // and after this session subscribes to push. It sends nothing if the server
  // has push off, the connection is not sealed, or the first merge with the
  // server blob is not complete. wakeSentRef holds the key of the last set
  // that this connection sent, so an equal set is not sent twice. A failed
  // send is tried again after 15 s.
  const wakeSentRef = useRef<string | null>(null);
  const [wakeEpoch, setWakeEpoch] = useState(0);
  useEffect(
    () =>
      onPushSubscribed(() => {
        wakeSentRef.current = null;
        setWakeEpoch((n) => n + 1);
      }),
    [],
  );
  const pushEnabled = state.authConfig?.push_enabled ?? false;
  useEffect(() => {
    if (state.wsState !== "open") {
      wakeSentRef.current = null;
      return undefined;
    }
    if (!remindersUID || !remindersSettled || !pushEnabled) return undefined;
    const c = clientRef.current;
    if (!c || !c.isSealed()) return undefined;
    const wakes = wakeSet(reminders, Date.now());
    const key = wakeKey(wakes);
    if (key === wakeSentRef.current) return undefined;
    wakeSentRef.current = key;
    let retry: number | undefined;
    c.request<ReminderWakesSetPayload, ReminderWakesAckPayload>(TypeReminderWakesSet, {
      wakes,
    }).catch((err) => {
      console.warn("reminder wakes: send failed:", err);
      if (wakeSentRef.current !== key) return;
      wakeSentRef.current = null;
      retry = window.setTimeout(() => setWakeEpoch((n) => n + 1), 15_000);
    });
    return () => window.clearTimeout(retry);
  }, [state.wsState, remindersUID, remindersSettled, pushEnabled, reminders, wakeEpoch]);
  // 87-8: the cold start from a reminder push. The worker opens
  // "/?reminder=<id>". The jump reads the reminder set and the channel list.
  // It waits until the set is settled and state holds the channel of the
  // reminder. If the channel does not come within 8 s, the jump runs anyway
  // and the Reminders panel opens. The jump drops an ID that the set does not
  // hold.
  useEffect(() => {
    const t = pendingOpenRef.current;
    if (!t?.reminderID || !remindersUID || !remindersSettled) return undefined;
    const go = () => {
      pendingOpenRef.current = null;
      openFromNotification(t);
    };
    const r = reminders.find((x) => x.id === t.reminderID);
    if (!r || state.channels[r.channelID]) {
      go();
      return undefined;
    }
    const timer = window.setTimeout(go, 8000);
    return () => window.clearTimeout(timer);
  }, [remindersUID, remindersSettled, reminders, state.channels, openFromNotification]);
  // 87-6: the banner of a reminder closes when the reminder is no longer
  // fired and open: done or snoozed, on this device or on another one.
  const firedBannerIDs = useRef<Set<string>>(new Set());
  useEffect(() => {
    const now = new Set(
      reminders.filter((r) => r.firedAt !== null && r.doneAt === null).map((r) => r.id),
    );
    for (const id of firedBannerIDs.current) {
      if (!now.has(id)) notifyBanners().closeReminder(id);
    }
    firedBannerIDs.current = now;
  }, [reminders]);
  // The panel actions below read the set from the store, as onSetReminder does.
  // They save nothing if the reminder is done or unknown, because markDone and
  // snoozeReminder then return null.
  const onDoneReminder = useCallback(
    (r: Reminder) => {
      if (!remindersUID) return;
      const next = markDone(loadReminders(remindersUID), r.id, Date.now());
      if (next) saveReminders(remindersUID, next);
    },
    [remindersUID],
  );
  const onSnoozeReminder = useCallback(
    (r: Reminder, dueAt: number) => {
      if (!remindersUID) return;
      const next = snoozeReminder(loadReminders(remindersUID), r.id, dueAt, Date.now());
      if (next) saveReminders(remindersUID, next);
    },
    [remindersUID],
  );
  // The pending reminder of the target message. The modal shows its due time
  // and the "remove" button. Null means the message has none.
  // The pending reminder of the target message. The modal shows its due time
  // and the "remove" button. Null means the message has none.
  const remindCurrent = remindTarget ? (pendingReminders.get(remindTarget.id) ?? null) : null;
  // "remove" marks the reminder done. It does not delete the preview, because
  // the message still exists. Like onSetReminder, it reads the set from the
  // store.
  const onRemoveReminder = useCallback(() => {
    const m = remindTarget;
    if (!remindersUID || !m) return;
    const next = retireForMessage(loadReminders(remindersUID), m.channelID, m.id, Date.now(), false);
    if (next) saveReminders(remindersUID, next);
    closeRemind();
  }, [remindTarget, remindersUID, closeRemind]);

  // Teardown. A deleted message must not keep a reminder or its preview. This
  // effect looks at the loaded messages of each reminder, and does not hook the
  // message_deleted frame. Known limit: if the history of the channel is not
  // loaded, the reminder keeps its preview until the channel loads. The
  // dropPreview argument also deletes the preview from a record that is
  // already done.
  useEffect(() => {
    if (!remindersUID || reminders.length === 0) return;
    let next: Reminder[] | null = null;
    for (const r of reminders) {
      if (r.doneAt !== null && r.preview === undefined) continue;
      const m = state.messages[r.channelID]?.find((x) => x.id === r.messageID);
      if (!m?.deleted) continue;
      next = retireForMessage(next ?? reminders, r.channelID, r.messageID, Date.now(), true) ?? next;
    }
    if (next) saveReminders(remindersUID, next);
  }, [reminders, state.messages, remindersUID]);

  // ---- 37-3: message editing --------------------------------------------
  //
  // Two independent editors, because there are two composers: the channel feed
  // and the open thread panel. Keeping them separate means cursor-up in a
  // thread edits your last REPLY, and the channel composer isn't hijacked by
  // an edit you started in the panel.
  const [editingFeed, setEditingFeed] = useState<{ id: string; body: string } | null>(null);
  const [editingThread, setEditingThread] = useState<{ id: string; body: string } | null>(null);

  // ---- 107-3: quoting -----------------------------------------------------
  //
  // Two again, and for the same reason: quoting inside the thread panel fills
  // the thread's composer, not the channel's. `key` is a counter, not the
  // quoted message's id -- quoting the same message twice has to insert
  // twice. Once handed over, the text is an ordinary draft; nothing here
  // remembers what was quoted or tells the server anything about it.
  const quoteSeq = useRef(0);
  const [quoteFeed, setQuoteFeed] = useState<{ key: string; text: string } | null>(null);
  const [quoteThread, setQuoteThread] = useState<{ key: string; text: string } | null>(null);
  const quoteInto = useCallback(
    (set: (q: { key: string; text: string }) => void) => (text: string) => {
      if (text === "") return;
      quoteSeq.current += 1;
      set({ key: String(quoteSeq.current), text });
    },
    [],
  );
  const onQuoteFeed = useMemo(() => quoteInto(setQuoteFeed), [quoteInto]);
  const onQuoteThread = useMemo(() => quoteInto(setQuoteThread), [quoteInto]);

  const canEditMessageOf = useCallback(
    (m: Message) => canEditMessage(m, state.user?.id ?? null, Date.now()),
    [state.user?.id],
  );

  // An editor is scoped to the thing it was opened from. Leaving that context
  // -- switching channel, or closing/changing the thread -- abandons the edit
  // rather than carrying a stale message id into a different conversation.
  useEffect(() => {
    setEditingFeed(null);
  }, [state.activeChannelID]);
  useEffect(() => {
    setEditingThread(null);
  }, [state.openThread?.threadID]);

  // Sending an edit is the same encrypt-then-frame path as a send, minus the
  // optimistic append: we wait for the authoritative message_edited push so
  // every device (including this one) converges on what the server stored.
  //
  // 83-3: an edit of a SIGNED original is itself a signed 0x02 envelope --
  // fresh client_msg_id, the original's replay triple as target, and
  // prev_rev_hash linking to the envelope currently displayed (the head of
  // the revision chain). A legacy original has no triple to target, so its
  // edits stay legacy sealed text (and render unsigned, as before).
  const submitEdit = useCallback(
    async (target: { id: string; body: string } | null, body: string): Promise<boolean> => {
      const cid = state.activeChannelID;
      const c = clientRef.current;
      if (!target || !cid || !c || !c.isOpen() || !ccRef.current || !state.user) return false;
      const source =
        (state.messages[cid] ?? []).find((m) => m.id === target.id) ??
        Object.values(state.threadMessages)
          .flat()
          .find((m) => m.id === target.id);
      if (!source) return false;
      let sendBody: string;
      let sendKeyVersion: number;
      try {
        // 83-5: rotate first if a shrink is unrotated; the server would
        // refuse the edit with rotation_required otherwise.
        if (!(await rotateIfDue(cid))) return false;
        if (source.sigActor && source.sigScope && source.sigClientMsgID) {
          const prevHex = source.editHeadHash ?? source.sigObjectHash;
          const senderTs = Date.now();
          const deviceID = getOrCreateDeviceId();
          const res = await ccRef.current.signAndEncryptEnvelope(cid, (keyVersion, fp): EditEnvelope => ({
            objType: OBJ_EDIT,
            channelID: cid,
            keyVersion,
            senderUserID: state.user!.id,
            senderEd25519Fp: fp,
            writerScope: deviceID,
            clientMsgID: randomUuid(), // fresh per edit
            targetSender: source.sigActor!,
            targetScope: source.sigScope!,
            targetClientMsgID: source.sigClientMsgID!,
            prevRevHash: prevHex ? hexToBytes(prevHex) : null,
            senderTs,
            bodyText: body,
            attachments: [], // 83-3 caveat: edits re-sign text only; bindings stay anchored in the original
          }));
          if (res.kind !== "encrypted") return false; // key vanished; leave the editor open
          sendBody = res.body;
          sendKeyVersion = res.keyVersion;
        } else {
          const enc = await ccRef.current.encryptForChannel(cid, body);
          if (enc.kind !== "encrypted") return false;
          sendBody = enc.body;
          sendKeyVersion = enc.keyVersion;
        }
        await editMessage(
          { request: (t, p) => c.request(t, p) },
          cid,
          source.id,
          source.ts.getTime(),
          sendBody,
          sendKeyVersion,
        );
        return true;
      } catch (err) {
        console.error("editMessage failed:", err);
        return false;
      }
    },
    [state.activeChannelID, state.messages, state.threadMessages, state.user, rotateIfDue],
  );

  // ---- 37-5: reactions ---------------------------------------------------
  //
  // The whole set is re-sealed and re-sent on every toggle. That is the point:
  // set_reactions replaces the row, so a double-click or a second device
  // converges instead of drifting, and the server never needs to understand
  // add-vs-remove (it cannot -- it can't read the emoji).
  //
  // No optimistic update. The authoritative reaction_update push is what
  // renders, so every device shows the same tally, and a rejected toggle
  // (message deleted underneath you) simply never appears.
  const [reactionPickerFor, setReactionPickerFor] = useState<Message | null>(null);

  const toggleReaction = useCallback(
    async (m: Message, emoji: string) => {
      const cid = state.activeChannelID;
      const c = clientRef.current;
      const cc = ccRef.current;
      if (!cid || !c || !c.isOpen() || !cc || !state.user) return;
      const sets = state.reactions[m.id] ?? [];
      const current = ownSet(sets, state.user.id);
      const next = toggle(current, emoji);
      try {
        // 83-3: a reaction on a SIGNED message is a signed 0x03 envelope
        // carrying the actor's whole set -- and a CLEAR is the same envelope
        // with an empty set, sealed and signed like any other (the
        // unencrypted "" clear verb is legacy-target-only now). prev_set_hash
        // links to the actor's previous set when this device knows it; after
        // a clear the chain restarts, which a verifier reads as exactly that.
        if (m.sigActor && m.sigScope && m.sigClientMsgID) {
          const own = sets.find((r) => r.userID === state.user!.id);
          const res = await cc.signAndEncryptEnvelope(cid, (keyVersion, fp): ReactionSetEnvelope => ({
            objType: OBJ_REACTION_SET,
            channelID: cid,
            keyVersion,
            actorUserID: state.user!.id,
            senderEd25519Fp: fp,
            writerScope: getOrCreateDeviceId(),
            clientMsgID: randomUuid(), // fresh per set
            targetSender: m.sigActor!,
            targetScope: m.sigScope!,
            targetClientMsgID: m.sigClientMsgID!,
            targetEnvHash: m.sigObjectHash ? hexToBytes(m.sigObjectHash) : null,
            prevSetHash: own?.setHashHex ? hexToBytes(own.setHashHex) : null,
            senderTs: Date.now(),
            emoji: next,
          }));
          if (res.kind !== "encrypted") return; // no key: fail closed
          await c.request(TypeSetReactions, {
            channel_id: cid,
            message_id: m.id,
            ts: m.ts.getTime(),
            body: res.body,
            key_version: res.keyVersion,
          });
          return;
        }
        // Legacy target (pre-83 message, no signed triple to bind to): the
        // pre-83-3 sealed-JSON path, including the unencrypted clear verb.
        if (next.length === 0) {
          await c.request(TypeSetReactions, {
            channel_id: cid,
            message_id: m.id,
            ts: m.ts.getTime(),
            body: "",
          });
          return;
        }
        const sealed = await cc.sealJSONForChannel(cid, next);
        if (sealed.kind !== "encrypted") return; // no key: fail closed
        await c.request(TypeSetReactions, {
          channel_id: cid,
          message_id: m.id,
          ts: m.ts.getTime(),
          body: sealed.body,
          key_version: sealed.keyVersion,
        });
      } catch (err) {
        console.error("setReactions failed:", err);
      }
    },
    [state.activeChannelID, state.reactions, state.user],
  );

  const confirmDeleteMessage = useCallback(async () => {
    const m = pendingDelete;
    const cid = state.activeChannelID;
    if (!m || !cid || !clientRef.current) {
      setPendingDelete(null);
      return;
    }
    // Deleting another member's message unilaterally asks twice; the first
    // confirm only advances.
    if (deleteAction === "unilateral" && deleteStep === 1) {
      setDeleteStep(2);
      return;
    }
    setDeleteBusy(true);
    try {
      if (deleteAction === "proposal") {
        // The server refuses a unilateral delete_message in democratic mode;
        // the vote is the only path. payload.ts is required to locate the
        // (ts-partitioned) row when the proposal executes.
        await clientRef.current.request(TypeGovPropose, {
          channel_id: cid,
          type: "delete_message",
          target_id: m.id,
          payload: { ts: m.ts.getTime() },
        });
      } else {
        await deleteMessage(
          { request: (t, p) => clientRef.current!.request(t, p) },
          cid,
          m.id,
          m.ts.getTime(),
        );
      }
    } catch (err) {
      console.error("deleteMessage failed:", err);
    } finally {
      setDeleteBusy(false);
      setPendingDelete(null);
      setDeleteStep(1);
    }
  }, [pendingDelete, state.activeChannelID, deleteAction, deleteStep]);


  // case where we were offline when the removal happened and missed the
  // rotate_needed push -- the durable flag closes the window on next open.
  useEffect(() => {
    const cid = state.activeChannelID;
    const ch = cid ? state.channels[cid] : undefined;
    if (!cid || !ch || !ccRef.current) return;
    if (!ch.rotationPending) return;
    // 83-5: any member holding the key rotates -- the owner is nothing special.
    if (keyStatus[cid] !== "ready") return; // need our key first
    let cancelled = false;
    (async () => {
      try {
        const ok = await rotateChannelKeyFor(cid, ch.memberIDs, ch.currentKeyVersion);
        if (!cancelled && ok) await refreshMemberKeyStatus();
      } catch (err) {
        console.error("rotation_pending catch-up failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    state.activeChannelID,
    state.channels,
    state.user,
    keyStatus,
    rotateChannelKeyFor,
    refreshMemberKeyStatus,
  ]);

  // Phase 11b-2 fix5: WS callbacks (onFrame, etc.) capture the
  // handleFrame closure ONCE at WSClient construction, before
  // state.user has been populated by the welcome event. Reading
  // state.user from those closures returns null forever. Refs let
  // us read the live value without re-creating the client.
  const userRef = useRef(state.user);
  userRef.current = state.user;
  const channelsRef = useRef(state.channels);
  // 83-5: sends awaiting an ack, keyed by frame ref, each with a rotate-and-
  // resend closure for the rotation_required rejection. Cleared on send_ack.
  const pendingSendsRef = useRef<Map<string, () => Promise<void>>>(new Map());
  const sendChannelRef = useRef<Map<string, string>>(new Map());
  channelsRef.current = state.channels;
  // 30-6: handleFrame gates roster seeding on the voice flag; same
  // stale-closure caveat as userRef above, so it reads through a ref.
  const voiceEnabledRef = useRef(state.voiceEnabled);
  voiceEnabledRef.current = state.voiceEnabled;
  // 33-3: mention detection runs inside handleFrame, so it reads its inputs
  // through refs for the same stale-closure reason as userRef above.
  const unreadRef = useRef(state.unread);
  unreadRef.current = state.unread;
  const activeChannelRef = useRef(state.activeChannelID);
  activeChannelRef.current = state.activeChannelID;
  // 53-1: read from the notification bus subscriber, which is installed once
  // and would otherwise close over the first render's value.
  const parkedRef = useRef(state.parked);
  parkedRef.current = state.parked;
  // 53-1: the parking lot's title, whether its row is shown, and (53-5) whether
  // parking also covers the rest of the app. Read this high up because the tab
  // badge and the notification bus below both need to know.
  const parking = selectParkingLotPrefs(state.prefs);
  // 53-5: the privacy screen is a property of being parked -- with nothing
  // hidden there is nothing to cover.
  const screened = state.parked && parking.screen;
  const screenedRef = useRef(screened);
  screenedRef.current = screened;
  // 43-6: whether this viewer takes part in typing indicators at all. Read
  // inside handleFrame, so it goes through a ref for the same stale-closure
  // reason as userRef above -- without it the store would keep filling, and
  // keep its sweep timer running, for someone who asked not to see any of it.
  const typingEnabled = selectChatPrefs(state.prefs).typingIndicators;
  const typingEnabledRef = useRef(typingEnabled);
  typingEnabledRef.current = typingEnabled;
  // 38-3: ensureKeyFor runs from both an effect and a push, so it reads which
  // channels have history through a ref rather than closing over the state.
  const historyLoadedRef = useRef(state.historyLoaded);
  historyLoadedRef.current = state.historyLoaded;
  // Assigned next to the visibilitychange effect, which declares tabVisible.
  const tabVisibleRef = useRef(true);
  // 45-3: the sound gate needs to know whether the viewer is actually there,
  // not merely whether the tab is on screen, and it is asked from inside
  // handleFrame -- so a ref, for the same reason as tabVisibleRef.
  const userIdleRef = useRef(false);
  // 40-2: deciding whether an arriving reply belongs to a thread the viewer
  // is part of needs both halves of the thread -- the parent lives in the
  // channel's messages, the replies in threadMessages -- and the decision
  // happens inside handleFrame, so both read through refs.
  const messagesRef = useRef(state.messages);
  messagesRef.current = state.messages;
  const threadMessagesRef = useRef(state.threadMessages);
  threadMessagesRef.current = state.threadMessages;
  // 40-4: the presence sound needs the state a friend is coming *from*,
  // read before the dispatch that overwrites it.
  const presenceRef = useRef(state.presence);
  presenceRef.current = state.presence;

  // 40-2: notification sounds. Shared with the profile panel's preview
  // buttons, so both halves agree about whether audio has been unlocked.
  const notifyRef = useRef<NotifySounds | null>(null);
  if (!notifyRef.current) notifyRef.current = notifySounds();
  // 50-2: the voice "call started" decision needs the roster as it stood
  // before the join being handled -- read inside handleFrame, so a ref.
  const voiceRostersRef = useRef(state.voiceRosters);
  voiceRostersRef.current = state.voiceRosters;
  // 50-2: the rules config, read inside handleFrame's bus consumer. Kept
  // current by subscribeRulesConfig below rather than by render.
  const rulesConfigRef = useRef<RulesConfig | null>(null);
  if (!rulesConfigRef.current) rulesConfigRef.current = loadRulesConfig();
  // 33-1: highest seq we've already sent a mark_read for, per channel.
  // Suppresses re-sends while the ack is in flight. Cleared on reconnect,
  // where the fresh listing re-establishes the real cursors anyway.
  const markReadSentRef = useRef<Map<string, number>>(new Map());
  // 42-4: the same, per thread. Cleared on reconnect for the same reason --
  // history rows carry the real cursors when they come back.
  const markThreadReadSentRef = useRef<Map<string, number>>(new Map());

  // 42-8: the inbox previews' CIPHERTEXT, keyed by thread id.
  //
  // Deliberately a ref and not state: state holds only decrypted previews (an
  // absent one means "not decrypted yet"), and putting ciphertext beside it
  // would give every row two sources of truth for the same field. The decrypt
  // pass reads from here and dispatches plaintext.
  const inboxCipherRef = useRef<
    Map<
      string,
      {
        channelID: string;
        headBody: string;
        headKeyVersion?: number;
        headDeleted: boolean;
        lastReplyBody: string;
        lastReplyKeyVersion?: number;
        lastReplyDeleted: boolean;
      }
    >
  >(new Map());
  // 62-3: newest-message ciphertext per channel, from the channel listing.
  // Same contract as inboxCipherRef above: state.activity holds only
  // decrypted previews, ciphertext waits here for the Zuckermode decrypt
  // pass (62-7). Keyed by channel id; seq lets the pass discard results a
  // live message superseded.
  const zuckerCipherRef = useRef<
    Map<string, { body: string; keyVersion?: number; seq: number; deleted: boolean }>
  >(new Map());
  // Channels whose stashed preview the decrypt pass already handled (or is
  // handling). A re-listing with a newer seq deletes the mark so the pass
  // runs again; same once-per-content bound as inboxWarmedRef.
  const zuckerWarmedRef = useRef<Set<string>>(new Set());
  // Channels we've already run the read-only key warm for this session. Bounds
  // the warm pass to once per channel however often the panel is reopened.
  const inboxWarmedRef = useRef<Set<string>>(new Set());
  // True while a "load more" request is in flight, so the ack appends instead of
  // replacing. A ref rather than state because handleFrame reads it.
  const inboxPagingRef = useRef(false);
  // The inbox rows as the frame handler last saw them. handleFrame is captured
  // once at WSClient construction, so it must not read state.threadInbox*.
  const threadInboxRef = useRef<ThreadInboxRow[]>([]);
  threadInboxRef.current = [...state.threadInboxActive, ...state.threadInboxAgedUnread];

  // Track which channel we've already fired fetch_history for. The
  // historyLoaded state flag covers ACK; this ref covers REQUEST so
  // we don't fire a duplicate during the round-trip.
  const historyRequestedRef = useRef<Set<string>>(new Set());

  // 55-1: channels with an older-page request in flight, so a jittery
  // sentinel can't stack requests. Cleared by the fetch_history ack.
  const olderInFlightRef = useRef<Set<string>>(new Set());

  // 42-10: threads with a fetch_thread in flight. Same split as
  // historyRequestedRef above -- this tracks the REQUEST, state.threadLoaded
  // tracks the ACK -- which is what lets the thread be re-fetched on every
  // open, reconnect and resume without stacking duplicate frames.
  const threadFetchInFlightRef = useRef<Set<string>>(new Set());

  // Track which channels we've subscribe_channeled. Avoids duplicate
  // sends on idempotent channel_event delivery.
  const subscribeSentRef = useRef<Set<string>>(new Set());
  // Removal-3: channels with a rotation currently in flight. Guards against the
  // two auto-rotate paths (rotate_needed push + rotation_pending catch-up)
  // firing concurrently for the same channel and racing into a doomed second
  // rotation (the server's monotonic guard rejects it with stale_key_version).
  const rotatingChannelsRef = useRef<Set<string>>(new Set());

  // 50-2/50-3: the notification bus consumer -- the one place events meet
  // the rules. Publishers (noteSound, the event frame cases) report what
  // happened; this resolves a priority, looks up the actions for it, and
  // drives the sinks: sound, OS banner, title blink.
  useEffect(() => {
    const unsubRules = subscribeRulesConfig((c) => {
      rulesConfigRef.current = c;
    });
    // The sound and banner sinks read dnd through their own gates; the
    // blink has no gate of its own, so it checks here.
    let dnd = loadSoundPrefs().dnd;
    const unsubPrefs = subscribeSoundPrefs((p) => {
      dnd = p.dnd;
    });
    const unsubBus = subscribeNotifyEvents((ev) => {
      const cfg = rulesConfigRef.current;
      if (!cfg) return;
      // 163-3: a blocked user's message, reaction, or mention gives no sound, banner, or blink.
      if (fromBlockedSender(ev, blockedRef.current)) return;
      const actions = actionsFor(resolvePriority(ev, cfg.rules), cfg.profiles);
      const moment = {
        tabVisible: tabVisibleRef.current,
        userIdle: userIdleRef.current,
        // 53-1: parked means the channel is on screen in name only.
        // 87-6: a reminder is about an old message, so an open channel does
        // not mean that the user already sees it.
        isRelevantSurfaceOpen:
          ev.type !== "reminder" &&
          !parkedRef.current &&
          !!ev.channelID &&
          ev.channelID === activeChannelRef.current,
      };
      // 53-5: with the privacy screen on, a chime is one more thing that says
      // "this window is a chat client and something just arrived in it" to the
      // person standing behind you. Without it, sounds still fire while parked:
      // a noise tells YOU something arrived without saying what.
      if (actions.sound && !screenedRef.current) notifyRef.current?.play(ev.type, moment);
      // 53-1: an OS banner carries the message text, so it would put on the
      // screen exactly what parking took off it.
      if (actions.banner && !parkedRef.current) notifyBanners().show(ev, moment);
      // blink() itself declines while the window is visible and focused.
      if (actions.blink && !dnd) titleController().blink();
      // 115-3: a DM waves its sender's name in the roster. Not while you are
      // looking at that very conversation -- the message arriving in front
      // of you is the whole event -- and never through the rules engine:
      // a wave is not a notification, it is the roster reacting.
      if (
        ev.type === "dm" &&
        ev.senderUserID &&
        flairWaveRef.current &&
        !(ev.channelID === activeChannelRef.current && tabVisibleRef.current)
      ) {
        waveStore.trigger(ev.senderUserID, Date.now());
      }
    });
    return () => {
      unsubRules();
      unsubPrefs();
      unsubBus();
    };
  }, []);

  // 50-3: clicking a banner focuses the window and goes to what it was
  // about, through openFromNotification (65-9). Installed once; dispatch is
  // stable for the app's lifetime.
  useEffect(() => {
    notifyBanners().setNavigateHandler(openFromNotification);
    // 65-7: a click on a push notification, with chalk open, goes to the same place.
    const offWeb = installPushOpenListener(openFromNotification);
    // 136-4d: a tap on a notification of the iOS app goes to the same place.
    const offIOS = installIOSOpenListener(openFromNotification, (t) => {
      // 143-2: the tap started the page. The target waits for its channel.
      pendingOpenRef.current = t;
    });
    return () => {
      offWeb();
      offIOS();
    };
  }, []);

  // --- WS lifecycle ----------------------------------------------------

  // Phase 09b sub-step 5b: defer WS connect until authStage is
  // "authed". Before that the user is on LoginScreen, RegisterScreen,
  // or RecoveryScreen; opening the WS prematurely would either fail
  // (no cookie → server rejects) or, worse, succeed with the wrong
  // identity. After authStage flips to "authed", the cookie is set
  // (by register/finish or authenticate/finish or persisted from a
  // previous session), the WS upgrade carries it, and the server
  // resolves the right user.
  //
  // On logout the auth_logged_out action flips authStage back to
  // "login"; this effect's cleanup runs client.stop() and the WS
  // closes cleanly. Subsequent login fires the effect again with the
  // new session cookie.
  useEffect(() => {
    if (state.authStage !== "authed") return;
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${wsProto}//${window.location.host}/ws`;
    const client = new WSClient({
      url,
      deviceId: getOrCreateDeviceId(),
      deviceType: classifyDevice(),
      // 142-5: several parts of the page hold the id, so the page starts again with a new one.
      onDeviceRefused: () => {
        clearDeviceId();
        window.location.reload();
      },
      onState: (s, detail) => dispatch({ kind: "ws_state", state: s, detail }),
      onWelcome: (w: WelcomePayload) => {
        dispatch({
          kind: "welcome",
          userID: w.user_id,
          deviceID: w.device_id,
          // phase 08c: handle threads to status badge
          handle: w.handle ?? "",
          channels: w.channels,
          voiceEnabled: !!w.voice_enabled, // 30-6
          wrapSigRequired: !!w.wrap_sig_required, // 82-6
          serverVersion: w.server_version, // 39-1
          serverCommit: w.server_commit,
        });
        // 65-7: after every connect, make the push subscription and the
        // server row agree.
        void reconcilePush(client);
        // 136-4d: the same for the iOS app, which has an APNs row and not a web push row.
        void reconcileNativePush(client);
      },
      onFrame: (f: Frame) => handleFrame(f),
      onServerPinWall: (info) => setServerPinWall(info), // 83-6
    });
    clientRef.current = client;
    client.start();
    return () => client.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.authStage]);



  // ---- Phase 30 (30-5c): app-level voice session lifecycle edges -------
  //
  // The persistent call (Discord behavior) is owned by voiceSession, not by
  // any component -- so the edges that used to ride on panel unmount are
  // explicit app-level events:
  //   * WS loss while connected  -> drop from the room (design §9, v1)
  //   * our room left the channel list (removed / deleted) -> teardown
  //   * logout -> full reset

  useEffect(() => {
    if (state.wsState !== "open") voiceSession.handleWsDown();
  }, [state.wsState]);

  useEffect(() => {
    voiceSession.leaveIfChannelGone(new Set(Object.keys(state.channels)));
  }, [state.channels]);

  // 140-9b: a page that starts can pass the login stage for a moment, until it knows its
  // user. That is no logout. A reset then would delete the rejoin hint of the last load.
  const wasAuthed = useRef(false);
  useEffect(() => {
    switch (resetVoice(wasAuthed.current, state.authStage)) {
      case "now":
        wasAuthed.current = false;
        voiceSession.reset();
        return;
      case "later": {
        const id = window.setTimeout(() => voiceSession.reset(), LOGIN_SETTLE_MS);
        return () => window.clearTimeout(id);
      }
      case "no":
        wasAuthed.current = state.authStage === "authed";
        return;
    }
  }, [state.authStage]);

  // Click-to-join (Addendum C, core): selecting a voice room connects to it,
  // Discord-style. This used to be a synchronous check inside the sidebar's
  // onSelect, but that raced ensureChannelKey (the effect above) -- on a
  // channel's first-ever visit the key isn't ready yet at click time, so the
  // join was skipped and the lobby's manual "join voice" button showed
  // instead; only a later visit (key already cached in keyStatus) joined
  // automatically. Keying this off keyStatus instead of the click makes both
  // cases the same: it fires as soon as the active channel is a voice room
  // AND its key is ready, whether that's immediate (cached) or async (first
  // visit).
  //
  // It must fire at most ONCE per selection, which is what autoJoinedForRef
  // enforces. session.join is only idempotent while we are in/joining the
  // room -- once you hang up it happily reconnects, and this effect's deps
  // include state.channels, whose identity is rebuilt by channels_loaded on
  // every socket connect (also by membership, rotation and governance
  // updates). Without the guard, hanging up while still viewing the room
  // meant the next reconnect silently dragged you back into the call. It
  // also keeps a WS drop consistent with design §9: you rejoin with a click,
  // not automatically. Selecting a different channel re-arms it, so leaving
  // and later re-picking the room still auto-joins.
  const autoJoinedForRef = useRef<string | null>(null);
  useEffect(() => {
    const cid = state.activeChannelID;
    if (autoJoinedForRef.current !== cid) autoJoinedForRef.current = null;
    if (!cid || !state.voiceEnabled || !state.user || !ccReady) return;
    const ch = state.channels[cid];
    if (!ch || ch.channelType !== "voice") return;
    if (keyStatus[cid] !== "ready") return;
    // 130-5: Do not join while the reducer picked the active channel. An
    // example is the newest channel on a fresh launch. The user did not open
    // that room. Without this check, every launch joined the voice room that
    // was created last. Only a selection joins.
    if (state.activeChannelAutoPicked) return;
    // 135-5: the phone joins from the call view's join button, not on a
    // selection.
    if (zuckerActive) return;
    if (autoJoinedForRef.current === cid) return;
    autoJoinedForRef.current = cid;
    void voiceSession.join({
      channelID: ch.id,
      channelName: ch.name,
      selfUserID: state.user.id,
      selfDeviceID: state.user.device,
      client: clientRef,
      cc: ccRef,
    });
  }, [state.activeChannelID, state.activeChannelAutoPicked, state.channels, state.voiceEnabled, state.user, ccReady, keyStatus, zuckerActive]);

  // 30-5i: auto-rejoin after a page reload. A reload cannot preserve WebRTC
  // state, so the prior session left a hint (sessionStorage). Once we're
  // authed, the socket is open, crypto is ready and the room's key is ready,
  // consume the hint EXACTLY ONCE and re-run the normal join. The ref guards
  // against a second attempt (crash-loop safety); consumeRejoinHint also
  // clears the hint, so a failed rejoin won't retry. Browsers may suspend
  // audio playback until the first click -- the call rail or the phone call
  // bar shows a nudge then.
  //
  // The ref re-arms whenever the socket is down: a mid-session drop during a
  // call also leaves a hint (handleWsDown), and each reconnect gets exactly
  // one shot at consuming it. A failed rejoin still can't loop -- the hint
  // is gone until the next drop re-creates it.
  const autoRejoinTried = useRef(false);
  const rejoinKeyAsked = useRef<string | null>(null);
  useEffect(() => {
    if (state.wsState !== "open") {
      autoRejoinTried.current = false;
      rejoinKeyAsked.current = null;
      return;
    }
    if (autoRejoinTried.current) return;
    if (
      state.authStage !== "authed" ||
      !ccReady ||
      !state.voiceEnabled ||
      !state.user
    ) {
      return;
    }
    const hint = voiceSession.snap().rejoinHint;
    if (!hint) {
      autoRejoinTried.current = true; // nothing to do; don't re-check forever
      return;
    }
    const ch = state.channels[hint.channelID];
    if (!ch || ch.channelType !== "voice") {
      voiceSession.dismissRejoin();
      autoRejoinTried.current = true;
      return;
    }
    if (keyStatus[hint.channelID] !== "ready") {
      // 140-9b: only the channel on the screen gets its key by itself, and a phone
      // shows the list after a reload. Ask one time for each connection.
      if (rejoinKeyAsked.current !== hint.channelID) {
        rejoinKeyAsked.current = hint.channelID;
        void ensureKeyFor(hint.channelID);
      }
      return; // wait for the key
    }
    autoRejoinTried.current = true;
    const consumed = voiceSession.consumeRejoinHint();
    if (!consumed || !state.user) return;
    if (!consumed.wsDrop) dispatch({ kind: "set_active_channel", channelID: ch.id });
    void voiceSession.join({
      channelID: ch.id,
      channelName: ch.name,
      selfUserID: state.user.id,
      selfDeviceID: state.user.device,
      client: clientRef,
      cc: ccRef,
    });
  }, [
    state.authStage,
    state.wsState,
    ccReady,
    state.voiceEnabled,
    state.user,
    state.channels,
    keyStatus,
    ensureKeyFor,
  ]);

  // Phase 23f (fail-closed): run EVERY message through the envelope-aware
  // open path before it reaches the reducer. It returns plaintext only for
  // properly decrypted ciphertext; a null/0 key_version body is replaced by a
  // blocked placeholder, so cleartext can never be displayed. When the crypto
  // isn't built yet, bodies are replaced with a placeholder too (we can't
  // read). 83-2: each row also gets its verification verdict + signed triple
  // (applyOpened), and a row whose envelope replay-triple is already bound to
  // a DIFFERENT server row is dropped -- rendered once, per D.1.
  // 83-3: one revision-chain walk per edited row per session. The walk is
  // fired from decryptAll (the only moment the decrypted envelope bytes are
  // in hand) and resolves into an edit_ancestry dispatch; failures leave the
  // honest default, "unknown" (rendered as unverified recency).
  const ancestryTriedRef = useRef<Set<string>>(new Set());
  function queueAncestryVerify(channelID: string, messageID: string, tsMs: number, currentBody: Uint8Array, env: EditEnvelope) {
    if (ancestryTriedRef.current.has(messageID)) return;
    ancestryTriedRef.current.add(messageID);
    void (async () => {
      const c = clientRef.current;
      const cc = ccRef.current;
      if (!c || !cc || !c.isOpen()) return;
      try {
        const ack = await c.request<FetchRevisionsPayload, FetchRevisionsAckPayload>(TypeFetchRevisions, {
          channel_id: channelID,
          message_id: messageID,
          ts: tsMs,
        });
        const revs: Uint8Array[] = [];
        for (const r of ack.revisions ?? []) {
          if (!r.key_version || !r.body) return; // legacy plaintext revision: honestly unverifiable
          const pt = await cc.decryptBytesForChannel(channelID, r.key_version, b64ToBytes(r.body));
          if (!pt) return; // key not held: leave unknown
          revs.push(pt);
        }
        const pub = await cc.resolveEnvelopeSignerKey(env.senderUserID, env.senderEd25519Fp);
        if (!pub) return;
        const res = await verifyRevisionChain(revs, currentBody, pub);
        dispatch({
          kind: "edit_ancestry",
          channelID,
          messageID,
          ancestry: res.ok ? "verified" : "unknown",
          originalHashHex: res.originalHashHex,
        });
      } catch {
        // revisions unavailable: the row stays at unverified recency
      }
    })();
  }

  async function decryptAll(msgs: Message[]): Promise<Message[]> {
    const cc = ccRef.current;
    const opened = await Promise.all(
      msgs.map(async (m): Promise<Message | null> => {
        // Phase 26: deleted messages carry no decryptable body; render the
        // tombstone placeholder and skip decryption entirely.
        if (m.deleted) return { ...m, body: "[message deleted]" };
        if (!cc) return { ...m, body: "[encrypted message -- key not available yet]" };
        const op = await cc.openMessageForChannel(m.channelID, m.keyVersion, m.body, {
          serverMsgID: m.id,
          senderUserID: m.senderUserID,
        });
        if (op.duplicate) return null; // replay: this envelope already renders under another row
        if (op.env?.objType === OBJ_EDIT && op.raw && sigValid(op.verify)) {
          // An edited message's current body: walk its revision chain in the
          // background so "unknown" ancestry can upgrade to verified.
          queueAncestryVerify(m.channelID, m.id, m.ts.getTime(), op.raw, op.env);
        }
        const next = applyOpened(m, op);
        // Decrypt the thread last-reply preview too (it's separate ciphertext
        // with its own key version), so the preview shows plaintext, not
        // base64. Display-text path: previews carry no verdict.
        if (next.lastReplyBody) {
          next.lastReplyBody = await cc.decryptForChannel(
            m.channelID,
            m.lastReplyKeyVersion,
            next.lastReplyBody,
          );
        }
        return next;
      }),
    );
    return opened.filter((m): m is Message => m !== null);
  }

  // 33-3: flag a channel as having a mention of the viewer.
  //
  // Only decrypted plaintext can answer this, so it happens here rather than
  // anywhere on the server. Skipped for DMs (every message in a DM is
  // addressed to you, so a mention badge would say nothing the unread dot
  // doesn't), for your own messages, and for the channel you're actively
  // looking at.
  function noteMention(channelID: string, senderUserID: string, body: string) {
    const me = userRef.current;
    if (!me?.handle) return;
    if (senderUserID === me.id) return;
    const ch = channelsRef.current[channelID];
    if (!ch || ch.isDM) return;
    if (channelID === activeChannelRef.current && tabVisibleRef.current) return;
    // 74-4: the caption, not the raw body -- an @handle inside a pasted
    // snippet or a preview's payload is not somebody addressing you.
    if (!mentionsHandle(messageText(body), me.handle)) return;
    dispatch({ kind: "mention_set", channelID });
  }

  // 42-7: the thread-level half of the same idea. A mention inside a reply makes
  // that THREAD need you even if you never took part in it -- which is the one
  // thing the server's `involved` flag cannot know, because it would have to
  // read the body.
  //
  // Deliberately not gated on the active channel the way noteMention is: a
  // thread badge is per thread, not per channel, so being in the channel does
  // not mean you have seen the thread.
  function noteThreadMention(threadID: string, senderUserID: string, body: string) {
    const me = userRef.current;
    if (!me?.handle) return;
    if (senderUserID === me.id) return;
    if (!mentionsHandle(messageText(body), me.handle)) return; // 74-4: as above
    dispatch({ kind: "thread_mention_set", threadID });
  }

  // 40-2 / 50-2: report a message that just arrived to the notification
  // bus. classify.ts still decides what kind of event it is; whether and
  // how it notifies is the rules engine's call, downstream of the bus.
  //
  // Live pushes only. The other caller of noteMention scans decrypted
  // history after a reload or a reconnect, and hooking this in there too
  // would empty the room every time someone opens a laptop -- the whole
  // backlog would play at once. Everything else (your own messages, the
  // channel you're reading, do-not-disturb, rate limiting) is handled
  // downstream in the bus consumer and gate.ts.
  function noteSound(
    m: { channelID: string; senderUserID: string; parentID?: string; threadID?: string },
    body: string,
  ) {
    const me = userRef.current;
    if (!me) return;
    const ch = channelsRef.current[m.channelID];
    if (!ch) return;
    const category = categoryForMessage(
      // 74-4: classify.ts reads the body only to test for a mention, so it
      // gets the caption -- an @handle inside pasted code must not promote a
      // plain message to the mention sound.
      { senderUserID: m.senderUserID, body: messageText(body), parentID: m.parentID },
      { id: me.id, handle: me.handle },
      { isDM: !!ch.isDM, threadInvolvesViewer: threadInvolvesMe(m, me.id) },
      mentionsHandle,
    );
    if (!category) return;
    publishNotifyEvent({
      type: category,
      senderUserID: m.senderUserID,
      channelID: m.channelID,
      threadID: m.parentID ? (m.threadID ?? m.parentID) : undefined,
      isDM: !!ch.isDM,
      senderHandle: ch.members.find((mem) => mem.userID === m.senderUserID)?.handle,
      channelName: ch.name || undefined,
      // Decrypted on this device; the banner sink renders it locally. 74-4:
      // through previewText, or a snippet or preview message would put its
      // sentinel and payload JSON in the notification banner.
      preview: previewText(body) || undefined,
    });
  }

  // Did the viewer write the parent of this reply, or any reply already in
  // its thread? Both halves are needed: the parent lives in the channel's
  // message list, the replies in threadMessages. A thread neither cached
  // nor loaded answers "no", which is the honest reading -- it means the
  // viewer hasn't opened it in this session.
  function threadInvolvesMe(
    m: { channelID: string; parentID?: string; threadID?: string },
    meID: string,
  ): boolean {
    if (!m.parentID) return false;
    const parent = (messagesRef.current[m.channelID] ?? []).find((x) => x.id === m.parentID);
    if (parent?.senderUserID === meID) return true;
    const tid = m.threadID ?? m.parentID;
    return (threadMessagesRef.current[tid] ?? []).some((r) => r.senderUserID === meID);
  }

  // 37-5: open one member's sealed reaction set. Anything unreadable -- no
  // key, a cleared set (empty body), a malformed array -- resolves to [],
  // which renders as "this person reacts with nothing" rather than as a
  // broken chip. Reaction sets are not worth a placeholder the way a message
  // body is.
  //
  // 83-3: sets are signed 0x03 envelopes now (legacy sealed-JSON still
  // opens, labelled unsigned inside the crypto layer). A signed set whose
  // TARGET triple does not match the message row it is attached to is
  // dropped -- a valid reaction relocated onto a different message is the
  // same relabeling attack the message frame check catches.
  async function openReactionSet(
    channelID: string,
    r: { body?: string; key_version?: number; user_id: string; message_id: string },
  ): Promise<{ emoji: string[]; setHashHex?: string }> {
    if (!r.body || !ccRef.current) return { emoji: [] };
    const op = await ccRef.current.openReactionSetForChannel(channelID, r.key_version, r.body, r.user_id);
    if (op.env) {
      const row = (messagesRef.current[channelID] ?? []).find((m) => m.id === r.message_id);
      if (
        row?.sigActor &&
        (op.env.targetSender !== row.sigActor ||
          op.env.targetScope !== row.sigScope ||
          op.env.targetClientMsgID !== row.sigClientMsgID)
      ) {
        return { emoji: [] }; // signed for a different message: refuse the relocation
      }
    }
    return { emoji: op.emoji, setHashHex: op.objectHashHex };
  }

  function handleFrame(f: Frame) {
    switch (f.type) {
      case TypeFetchThreadAck: {
        // Phase 10c: server returned the replies for a thread.
        const p = f.payload as FetchThreadAckPayload;
        // 42-10: the request is finished when the frame lands, not when the
        // bodies finish decrypting -- clearing inside the .then would leave a
        // window where an already-answered thread still reads as in flight.
        threadFetchInFlightRef.current.delete(p.thread_id);
        void decryptAll((p.messages ?? []).map(wireToMessage)).then((msgs) => {
          msgs.sort((a, b) => a.seq - b.seq);
          dispatch({ kind: "thread_loaded", threadID: p.thread_id, messages: msgs });
        });
        break;
      }
      case TypeSendAck: {
        // Our own send committed. Retire the optimistic row deterministically
        // (see reducer case "send_ack"): the live echo is suppressed for this
        // connection and history carries no client_msg_id, so this ack is the
        // only authoritative signal that our optimistic row is now persisted.
        const p = f.payload as SendAckPayload;
        pendingSendsRef.current.delete("send-" + p.client_msg_id); // 83-5: committed, no retry
        sendChannelRef.current.delete("send-" + p.client_msg_id);
        dispatch({
          kind: "send_ack",
          channelID: p.channel_id,
          clientMsgID: p.client_msg_id,
          id: p.id,
          seq: p.seq,
          ts: new Date(p.ts),
        });
        // 40-4: off by default. isRelevantSurfaceOpen is false rather than
        // "is this the active channel" on purpose -- you almost always send
        // to the channel you're looking at, and passing true would make the
        // setting do nothing at all.
        notifyRef.current?.play("send_confirm", {
          tabVisible: tabVisibleRef.current,
          userIdle: userIdleRef.current,
          isRelevantSurfaceOpen: false,
        });
        break;
      }
      case TypeTypingUpdate: {
        const p = f.payload as TypingUpdatePayload;
        // Two guards the server already applies, repeated here because a
        // mixed-version fleet is cheaper to survive than to diagnose: never
        // show ourselves, and ignore thread pings (nothing renders them, and
        // "alice is typing" in the channel while she replies in a thread
        // nobody has open would be actively wrong).
        // userRef, not state.user: handleFrame is captured by the WS effect
        // before welcome lands, so the closure's state.user is null forever.
        if (!typingEnabledRef.current) break;
        if (!p.user_id || p.user_id === userRef.current?.id) break;
        if (p.thread_id) break;
        typingStore.note(p.channel_id, p.user_id, Date.now());
        break;
      }

      case TypeMessage: {
        const wire = f.payload as MessagePayload;
        const m = wireToMessage(wire);
        // They were typing this. Drop the name now rather than leaving it up
        // for the rest of the TTL, which reads as a second message coming.
        // Keyed on the user, not m.sender -- that field is a device id.
        if (m.senderUserID) typingStore.clearUser(m.channelID, m.senderUserID);
        // 115-2: the flame counts arrivals, readable or not, before the
        // decrypt -- a message you cannot open yet is still a message. Live
        // pushes only, for noteSound's reason: history would light every
        // room on every reload. Gated on the pref so a reader with flair
        // off keeps no clock running.
        if (flairFlameRef.current) burstStore.note(m.channelID, Date.now());
        // Phase 23f (fail-closed): always decrypt before dispatch; a null-
        // version or undecryptable body becomes a placeholder, never
        // cleartext. 83-2: the open path also verifies the envelope; the
        // dispatched row carries the verdict, the signed sender wins the
        // frame on any signature-valid verdict, and a replayed envelope
        // (triple bound to another server row) is dropped before dispatch.
        if (ccRef.current) {
          void ccRef.current
            .openMessageForChannel(m.channelID, m.keyVersion, m.body, {
              serverMsgID: m.id,
              senderUserID: m.senderUserID,
            })
            .then((op) => {
              if (op.duplicate) return; // replay: rendered once already
              const msg = applyOpened(m, op);
              dispatch({ kind: "message", message: msg });
              noteMention(msg.channelID, msg.senderUserID, msg.body); // 33-3
              if (msg.parentID) {
                // 42-7: a reply naming us makes its thread need us.
                noteThreadMention(msg.threadID ?? msg.parentID, msg.senderUserID, msg.body);
              }
              noteSound(msg, msg.body); // 40-2
            });
        } else {
          dispatch({
            kind: "message",
            message: { ...m, body: "[encrypted message -- key not available yet]" },
          });
          // Still worth a sound: a message you can't read yet is a message.
          // The empty body is deliberate -- classifying an unreadable
          // message as a mention would be guessing.
          noteSound(m, "");
        }
        break;
      }



      case TypeMessageDeleted: {
        const p = f.payload as MessageDeletedPayload;
        dispatch({
          kind: "message_deleted",
          channelID: p.channel_id,
          messageID: p.message_id,
          deletedBy: p.deleted_by || undefined,
          deletedAt: p.deleted_at ? new Date(p.deleted_at) : undefined,
        });
        break;
      }

      case TypeMessageEdited: {
        const p = f.payload as MessageEditedPayload;
        // Same fail-closed decrypt as the message push: the edited body is
        // ciphertext, and an undecryptable one becomes a placeholder rather
        // than being dispatched raw. If this client is the editor, this is
        // also what closes the editor -- we never optimistically apply an
        // edit, so the server's copy is the only one that ever renders.
        //
        // No noteMention here: the push carries no sender, and noteMention's
        // "skip your own messages" test is by sender id, so an edit to your
        // own message would badge you for mentioning yourself. An edit that
        // introduces a new mention therefore doesn't raise the badge -- a
        // small gap, and the honest one until the push carries a sender.
        //
        // 83-3: the body may be a signed 0x02 envelope. Verify it, hold its
        // signed TARGET against the row it is being applied to (a valid edit
        // of a different message relabeled onto this row is a frame
        // mismatch), and classify ancestry against the head we hold.
        const applyEdited = (body: string) => {
          dispatch({
            kind: "message_edited",
            channelID: p.channel_id,
            messageID: p.message_id,
            body,
            keyVersion: p.key_version || undefined,
            editedAt: new Date(p.edited_at),
          });
        };
        if (ccRef.current) {
          void ccRef.current.openEditForChannel(p.channel_id, p.key_version, p.body).then((op) => {
            if (op.env?.objType !== OBJ_EDIT) {
              applyEdited(op.text); // legacy edit (or placeholder); reducer downgrades to unsigned
              return;
            }
            const e = op.env;
            const row =
              (messagesRef.current[p.channel_id] ?? []).find((m) => m.id === p.message_id) ??
              Object.values(threadMessagesRef.current)
                .flat()
                .find((m) => m.id === p.message_id);
            let verify = op.verify;
            let editHeadHash: string | undefined;
            let editPrevRevHash: string | undefined;
            let editAncestry: EditAncestry | undefined;
            if (sigValid(op.verify)) {
              if (
                row?.sigActor &&
                (e.targetSender !== row.sigActor ||
                  e.targetScope !== row.sigScope ||
                  e.targetClientMsgID !== row.sigClientMsgID)
              ) {
                // Signed edit of some OTHER message, applied to this row.
                verify = "mismatch";
                editAncestry = "forked";
              } else {
                editHeadHash = op.objectHashHex;
                editPrevRevHash = e.prevRevHash ? bytesToHex(e.prevRevHash) : undefined;
                editAncestry = classifyLiveEdit(
                  editPrevRevHash ?? null,
                  row?.editHeadHash ?? row?.sigObjectHash,
                );
              }
            }
            dispatch({
              kind: "message_edited",
              channelID: p.channel_id,
              messageID: p.message_id,
              body: op.text,
              keyVersion: p.key_version || undefined,
              editedAt: new Date(p.edited_at),
              verify,
              editHeadHash,
              editPrevRevHash,
              editAncestry,
            });
          });
        } else {
          applyEdited("[encrypted message -- key not available yet]");
        }
        break;
      }

      case TypeReactionUpdate: {
        const p = f.payload as ReactionUpdatePayload;
        void openReactionSet(p.channel_id, p.reaction).then(({ emoji, setHashHex }) => {
          dispatch({
            kind: "reaction_set",
            messageID: p.reaction.message_id,
            userID: p.reaction.user_id,
            emoji,
            setHashHex,
          });
        });
        break;
      }

      case TypeFetchReactionsAck: {
        const p = f.payload as FetchReactionsAckPayload;
        // Decrypt the whole batch, then dispatch ONE merge: a dispatch per row
        // would re-render the feed once per reaction in the loaded window.
        void Promise.all(
          p.reactions.map(async (r) => ({
            r,
            opened: await openReactionSet(p.channel_id, r),
          })),
        ).then((rows) => {
          const byMessageID: Record<string, ReactionSet[]> = {};
          for (const { r, opened } of rows) {
            if (opened.emoji.length === 0) continue;
            (byMessageID[r.message_id] ??= []).push({
              userID: r.user_id,
              emoji: opened.emoji,
              setHashHex: opened.setHashHex,
            });
          }
          if (Object.keys(byMessageID).length > 0) {
            dispatch({ kind: "reactions_merged", byMessageID });
          }
        });
        break;
      }

      // gov-2: governance pushes -- mode change + proposal lifecycle.
      case TypeGovernanceEvent: {
        const p = f.payload as GovernanceEventPayload;
        switch (p.kind) {
          case GovEventModeChanged:
            dispatch({
              kind: "governance_mode_changed",
              channelID: p.channel_id,
              mode: p.mode ?? "dictator",
            });
            break;
          case GovEventProposalOpened:
            if (p.proposal)
              dispatch({ kind: "proposal_opened", channelID: p.channel_id, proposal: wireToProposal(p.proposal) });
            break;
          case GovEventProposalUpdated:
            if (p.proposal)
              dispatch({ kind: "proposal_updated", channelID: p.channel_id, proposal: wireToProposal(p.proposal) });
            break;
          case GovEventProposalResolved:
            if (p.proposal)
              dispatch({ kind: "proposal_resolved", channelID: p.channel_id, proposal: wireToProposal(p.proposal) });
            break;
        }
        // 50-2: a proposal opening or resolving is worth telling the
        // viewer about -- it is time-boxed, and missing it means missing
        // the vote. Their own proposals stay quiet (events.ts).
        if (
          userRef.current &&
          governanceEventNotifies({
            kind: p.kind,
            createdBy: p.proposal?.created_by,
            meID: userRef.current.id,
          })
        ) {
          publishNotifyEvent({
            type: "governance",
            senderUserID: p.proposal?.created_by,
            channelID: p.channel_id,
            channelName: channelsRef.current[p.channel_id]?.name || undefined,
            preview: p.kind === GovEventProposalOpened ? "a proposal opened" : "a proposal resolved",
          });
        }
        break;
      }

      // Phase 9.7a: preferences round-trip.
      case TypePrefsGetAck: {
        const ack = f.payload as PrefsAckPayload;
        dispatch({ kind: "prefs_loaded", prefs: ack.prefs as never });
        break;
      }
      case TypePrefsSetAck: {
        const ack = f.payload as PrefsAckPayload;
        dispatch({ kind: "prefs_merged", prefs: ack.prefs as never });
        break;
      }
      case TypePrefsChanged: {
        const push = f.payload as PrefsAckPayload;
        dispatch({ kind: "prefs_merged", prefs: push.prefs as never });
        break;
      }
      case TypeError: {
        const e = f.payload as ErrorPayload;
        // 83-5: a send refused because a membership shrink was unrotated.
        // Rotate (atomically, any member) and re-send once; the retry
        // closure is registered by onSend under the send's ref.
        if (e.code === "dm_blocked" && f.ref && pendingSendsRef.current.has(f.ref)) {
          const refusedIn = sendChannelRef.current.get(f.ref);
          pendingSendsRef.current.delete(f.ref);
          sendChannelRef.current.delete(f.ref);
          dispatch({ kind: "message_send_refused", clientMsgID: f.ref.slice("send-".length) });
          if (refusedIn) setDmRefused((prev) => ({ ...prev, [refusedIn]: true }));
          clientRef.current?.send(TypeFriendList, {});
        }
        if (e.code === "rotation_required" && f.ref && pendingSendsRef.current.has(f.ref)) {
          const retry = pendingSendsRef.current.get(f.ref)!;
          pendingSendsRef.current.delete(f.ref);
          void retry().catch((err) => console.error("rotation_required retry failed:", err));
          break;
        }
        // Phase 07 surfaced errors in a banner; phase 08b drops them
        // into the console for now. A toast component is a polish
        // pass.
        console.warn("chalk error:", e.code, e.message);
        // 40-4: until that toast exists, this sound is the only thing that
        // tells a user something failed without the console open.
        notifyRef.current?.play("error", {
          tabVisible: tabVisibleRef.current,
          userIdle: userIdleRef.current,
          isRelevantSurfaceOpen: false,
        });
        break;
      }
      case TypeListChannelsAck: {
        const p = f.payload as ListChannelsAckPayload;
        const channels = (p.channels ?? []).map(wireToChannel);
        // 83-7: every listing is an observation -- channel open, reconnect,
        // the periodic refresh. No wraps happen on this path, so ordering is
        // trivial; what it buys is early detection for channels the user has
        // not opened. Sequential and background: pinned members cost one idb
        // read each.
        void (async () => {
          for (const ch of channels) {
            await observeRosterFor(ch.id, ch.memberIDs);
          }
        })();
        // 62-3: stash newest-message ciphertext for the Zuckermode preview
        // pass before dispatching -- metadata renders immediately, previews
        // fill in as each channel's key settles. A re-listing (reconnect)
        // with a newer seq replaces the stash so the pass re-decrypts.
        for (const w of p.channels ?? []) {
          if (!w.last_msg_seq || w.last_msg_seq <= 0) continue;
          const prev = zuckerCipherRef.current.get(w.id);
          if (prev !== undefined && prev.seq >= w.last_msg_seq) continue;
          zuckerCipherRef.current.set(w.id, {
            body: w.last_msg_body ?? "",
            keyVersion: w.last_msg_key_version,
            seq: w.last_msg_seq,
            deleted: w.last_msg_deleted === true,
          });
          zuckerWarmedRef.current.delete(w.id);
        }
        dispatch({
          kind: "channels_loaded",
          channels,
        });
        // 143-2: in the same tick, so the automatic pick loads no history.
        restorePlace(channels);
        // 30-5: seed sidebar occupancy for every voice room. The channel
        // list is (re)fetched on every connect, so this also refreshes
        // rosters after a reconnect; joined/left/state pushes keep them
        // current in between. Fire-and-forget per channel: a failed
        // roster fetch degrades to an empty sublist, nothing else.
        const rosterClient = clientRef.current;
        if (rosterClient && rosterClient.isOpen() && voiceEnabledRef.current) {
          for (const ch of channels) {
            if (ch.channelType !== "voice") continue;
            rosterClient
              .request<{ channel_id: string }, VoiceRosterAckPayload>(
                TypeVoiceRoster,
                { channel_id: ch.id },
              )
              .then((ack) => {
                dispatch({
                  kind: "voice_roster_set",
                  channelID: ack.channel_id,
                  roster: (ack.roster ?? []).map((w) => ({
                    userID: w.user_id,
                    deviceID: w.device_id,
                    muted: !!w.muted,
                    videoOn: !!w.video_on,
                    screenOn: !!w.screen_on,
                    deafened: !!w.deafened,
                  })),
                });
              })
              .catch((err) => console.warn("voice_roster seed:", err));
          }
        }
        break;
      }
      case TypeFetchHistoryAck: {
        const p = f.payload as FetchHistoryAckPayload;
        // 55-1: the paging guard clears on ANY page for the channel, and a
        // short page means the beginning of the channel is loaded. Counted
        // on the raw rows (every sender asks for HISTORY_PAGE_SIZE), before
        // decryption can do anything to the list.
        olderInFlightRef.current.delete(p.channel_id);
        const complete = pageMarksComplete((p.messages ?? []).length);
        void decryptAll((p.messages ?? []).map(wireToMessage)).then((messages) => {
          dispatch({ kind: "history_loaded", channelID: p.channel_id, messages, complete });
          // 33-3: scan the messages that are still unread for a mention of
          // the viewer. This is what re-establishes mention dots after a
          // reload or on a device that was offline -- the flag isn't stored
          // anywhere, because only a client can compute it. Messages older
          // than this page of history are not scanned.
          const cursor = unreadRef.current[p.channel_id]?.lastReadSeq ?? 0;
          for (const m of messages) {
            if (m.seq <= cursor) continue;
            noteMention(m.channelID, m.senderUserID, m.body);
          }
        });
        break;
      }
      // 33-1: both frames carry the same shape. The ack confirms our own
      // mark_read (possibly clamped); the push is another of this user's
      // devices having read the channel.
      case TypeMarkReadAck:
      case TypeReadState: {
        const p = f.payload as ReadStatePayload;
        dispatch({
          kind: "read_state",
          channelID: p.channel_id,
          lastReadSeq: p.last_read_seq,
        });
        break;
      }
      // 42-4: same pairing one level down. The ack confirms our own
      // mark_thread_read (possibly clamped); the push is another of this
      // user's devices having read the thread -- which is what makes a badge
      // cleared on a phone clear on a laptop.
      case TypeMarkThreadReadAck:
      case TypeThreadReadState: {
        const p = f.payload as ThreadReadStatePayload;
        dispatch({
          kind: "thread_read_state",
          threadID: p.thread_id,
          lastReadSeq: p.last_read_seq,
        });
        break;
      }
      // 42-6/42-8: a page of the thread inbox. Rows are dispatched with
      // metadata only so they render immediately; the ciphertext previews go
      // into a ref for the decrypt pass, which fills them in per channel as each
      // channel's key settles.
      case TypeThreadInboxAck: {
        const p = f.payload as ThreadInboxAckPayload;
        const activeWire = p.active ?? [];
        const agedWire = p.aged_unread ?? [];
        for (const w of [...activeWire, ...agedWire]) {
          inboxCipherRef.current.set(w.thread_id, {
            channelID: w.channel_id,
            headBody: w.head_body ?? "",
            headKeyVersion: w.head_key_version,
            headDeleted: w.head_deleted === true,
            lastReplyBody: w.last_reply_body ?? "",
            lastReplyKeyVersion: w.last_reply_key_version,
            lastReplyDeleted: w.last_reply_deleted === true,
          });
        }
        dispatch({
          kind: "thread_inbox_loaded",
          active: activeWire.map(wireToThreadInboxRow),
          agedUnread: agedWire.map(wireToThreadInboxRow),
          unreadTotal: p.unread_involved_total ?? 0,
          hasMoreActive: p.has_more_active === true,
          windowHours: p.active_window_hours || 48,
          // A page request carries before_ts; the ref tells us which this was.
          append: inboxPagingRef.current,
        });
        inboxPagingRef.current = false;
        break;
      }
      // 112-3: the channel's pictures, and the pushes that change them.
      case TypeListAvatarsAck: {
        const p = f.payload as ListAvatarsAckPayload;
        dispatch({
          kind: "avatars_loaded",
          channelID: p.channel_id,
          avatars: (p.avatars ?? []).map((a) => ({
            userID: a.user_id,
            attachmentID: a.attachment_id,
          })),
        });
        break;
      }
      case TypeAvatarUpdate: {
        const p = f.payload as AvatarUpdatePayload;
        dispatch({
          kind: "avatar_updated",
          channelID: p.channel_id,
          userID: p.user_id,
          attachmentID: p.attachment_id ?? "",
        });
        break;
      }
      case TypeSetAvatarAck: {
        // The push settles every other device; this settles the tab that
        // asked, without waiting for its own echo.
        const p = f.payload as SetAvatarAckPayload;
        if (state.user?.id) {
          dispatch({
            kind: "avatar_updated",
            channelID: p.channel_id,
            userID: state.user.id,
            attachmentID: p.attachment_id ?? "",
          });
        }
        break;
      }
      case TypeUpdateChannelAck: {
        // 106-2: the requesting tab's copy of the rename. The push
        // (channel_event{updated}) reaches this tab too; the reducer folds
        // the second one as a no-op.
        const p = f.payload as UpdateChannelAckPayload;
        dispatch({
          kind: "channel_updated",
          channelID: p.channel.id,
          name: p.channel.name,
          shortName: p.channel.short_name ?? "",
          banner: normalizeBanner(p.channel.banner), // 111-7
        });
        break;
      }
      case TypeCreateChannelAck: {
        const p = f.payload as CreateChannelAckPayload;
        dispatch({ kind: "channel_added", channel: wireToChannel(p.channel) });
        dispatch({ kind: "close_create_modal" });
        // Subscribe to the new channel so subsequent messages route here.
        // Creator-side: we're already in channel_members, server's
        // hello-time loop would catch it on the NEXT connect, but we
        // can save the reconnect by subscribing now.
        const cid = p.channel.id;
        if (clientRef.current && !subscribeSentRef.current.has(cid)) {
          subscribeSentRef.current.add(cid);
          clientRef.current.send<SubscribeChannelPayload>(TypeSubscribeChannel, {
            channel_id: cid,
          });
        }
        // Activate the new channel.
        dispatch({ kind: "set_active_channel", channelID: cid });
        // 130-3: A quick room exists to be shared, so its guest links open at
        // once. The lone creator makes the key, so the key is ready at once.
        if (quickRoomPendingRef.current) {
          quickRoomPendingRef.current = false;
          setQuickRoomOpen(false);
          setGuestInvitesOpen(true);
        }
        break;
      }
      case TypeChannelEvent: {
        const p = f.payload as ChannelEventPayload;
        if (p.kind === "key_available" && p.channel) {
          // 38-3: a holder just deposited our wrapped space key. Re-run the
          // ensure so a channel that settled as "waiting" picks the key up now.
          // The summary is minimal (id + version) -- everything else comes from
          // the channel row we already hold, so nothing here touches state.
          void ensureKeyFor(p.channel.id);
          break;
        }
        if (p.kind === "member_added" && p.channel) {
          // Add-member: update the roster from the summary. If WE hold the
          // channel key, reshare it so the newcomer gets the current key
          // (idempotent: skips members who already have a wrap). Any key holder
          // doing this is safe and fixes the offline-inviter case.
          const cid = p.channel.id;
          // 38-2: through the ref, not state -- handleFrame is captured once at
          // WSClient construction, when the channel map is still empty, so a
          // direct state read here reports EVERY channel as unknown.
          const before = channelsRef.current[cid];
          const handles = new Map(
            (p.channel.members ?? []).map((m) => [m.user_id, m.handle ?? ""]),
          );
          if (before) {
            const known = new Set(before.memberIDs);
            for (const id of p.channel.member_ids ?? []) {
              if (!known.has(id)) {
                dispatch({
                  kind: "channel_member_added",
                  channelID: cid,
                  userID: id,
                  handle: handles.get(id) ?? "",
                });
                // 83-7: event-sourced -- the join notice above already says it.
                rosterObserver().expectChange(cid, "add", id);
              }
            }
            if (ccRef.current) {
              // 83-7: persist the observed roster BEFORE the reshare wraps.
              void observeRosterFor(cid, p.channel.member_ids ?? [])
                .then(() => ccRef.current!.reshareKey(cid, p.channel.member_ids ?? []))
                .then(() => refreshMemberKeyStatus())
                .catch((err) => console.error("reshare on member_added failed:", err));
            }
          } else {
            dispatch({ kind: "channel_added", channel: wireToChannel(p.channel) });
            if (clientRef.current && !subscribeSentRef.current.has(cid)) {
              subscribeSentRef.current.add(cid);
              clientRef.current.send<SubscribeChannelPayload>(TypeSubscribeChannel, {
                channel_id: cid,
              });
            }
          }
          break;
        }
        if (p.kind === "member_removed" && p.channel) {
          // Member removal: update the roster. If WE were removed, the reducer
          // drops the channel entirely. rotation_pending is reflected from the
          // summary so the panel can show it.
          const cid = p.channel.id;
          const before = channelsRef.current[cid]; // 38-2: see member_added
          const after = new Set(p.channel.member_ids ?? []);
          if (before) {
            for (const id of before.memberIDs) {
              if (!after.has(id)) {
                dispatch({ kind: "channel_member_removed", channelID: cid, userID: id });
                rosterObserver().expectChange(cid, "rm", id); // 83-7: event-sourced
              }
            }
          }
          void observeRosterFor(cid, p.channel.member_ids ?? []); // 83-7: adopt the baseline
          dispatch({
            kind: "channel_rotation_pending_set",
            channelID: cid,
            pending: p.channel.rotation_pending ?? false,
          });
          // 161-3: after an account deletion the server hands the channels of
          // the user to another member. The new owner is in created_by.
          if (p.channel.created_by) {
            dispatch({ kind: "channel_owner_set", channelID: cid, createdBy: p.channel.created_by });
          }
          break;
        }
        if (p.kind === "rotate_needed" && p.channel) {
          // Member removal: the server is asking the owner to rotate (the removed
          // member must lose access to future messages). Auto-rotate silently.
          const cid = p.channel.id;
          dispatch({ kind: "channel_rotation_pending_set", channelID: cid, pending: true });
          const ch = channelsRef.current[cid]; // 38-2: see member_added
          const members = ch ? ch.memberIDs : (p.channel.member_ids ?? []);
          const curVer = ch ? ch.currentKeyVersion : (p.channel.current_key_version ?? 1);
          void rotateChannelKeyFor(cid, members, curVer).catch((err) =>
            console.error("auto-rotate on rotate_needed failed:", err),
          );
          break;
        }
        if (p.kind === "key_rotated" && p.channel) {
          // Phase 25-2: the channel's key was rotated. Adopt the new version
          // (the summary carries it), tell ChannelCrypto, and re-ensure the key
          // so we fetch our new-version wrap and encrypt under it going forward.
          const cid = p.channel.id;
          const newVer = p.channel.current_key_version ?? 1;
          dispatch({ kind: "channel_key_version_updated", channelID: cid, currentKeyVersion: newVer });
          if (ccRef.current) {
            ccRef.current.setCurrentKeyVersion(cid, newVer);
            const ch = channelsRef.current[cid]; // 38-2: see member_added
            const members = ch ? ch.memberIDs : (p.channel.member_ids ?? []);
            const createdBy = ch ? ch.createdBy : p.channel.created_by;
            void ccRef.current
              .ensureChannelKey(cid, members, createdBy)
              .then((status) => setKeyStatus((s) => ({ ...s, [cid]: status })))
              .catch((err) => console.error("post-rotation ensureChannelKey failed:", err));
          }
          break;
        }
        if (p.kind === "updated" && p.channel) {
          // 106-2: a rename (or short-name change) by the owner. Only the
          // names are adopted -- the summary is built without a user scope,
          // so its read seed is zeros and must not touch the row otherwise.
          dispatch({
            kind: "channel_updated",
            channelID: p.channel.id,
            name: p.channel.name,
            shortName: p.channel.short_name ?? "",
            banner: normalizeBanner(p.channel.banner), // 111-7
          });
          break;
        }
        if (p.kind === "added" && p.channel) {
          dispatch({ kind: "channel_added", channel: wireToChannel(p.channel) });
          const cid = p.channel.id;
          if (clientRef.current && !subscribeSentRef.current.has(cid)) {
            subscribeSentRef.current.add(cid);
            clientRef.current.send<SubscribeChannelPayload>(TypeSubscribeChannel, {
              channel_id: cid,
            });
          }
          // 50-2: being added to a channel is news for the person added --
          // and "added" is exactly that; the kinds existing members see
          // (member_added etc.) stay quiet (events.ts).
          if (channelEventNotifies(p.kind)) {
            publishNotifyEvent({
              type: "channel_added",
              channelID: cid,
              channelName: p.channel.name || undefined,
            });
          }
        }
        // Phase 11c-7: a member (possibly us) was removed from a
        // channel. If it's us, drop the channel from the sidebar live.
        // 80-14: "deleted" is an ephemeral room reaching its expiry (or an
        // operator purge). Same teardown as being removed -- the row leaves
        // the roster, and the channels-effect makes the voice session leave
        // if this was its room.
        if ((p.kind === "removed" || p.kind === "deleted") && p.channel) {
          const cid = p.channel.id;
          dispatch({ kind: "channel_removed", channelID: cid });
          typingStore.clearChannel(cid);
          // Allow a future re-add to re-subscribe.
          subscribeSentRef.current.delete(cid);
        }
        break;
      }
      case TypeFriendListAck: {
        const p = f.payload as FriendListAckPayload;
        // Phase 06 wire shape: four bucketed arrays. Accepted goes
        // to the friend picker; pending_incoming + pending_outgoing
        // populate the FriendsPanel (Phase 9.6a).
        const toFriend = (fs: { user_id: string; handle?: string }) => ({
          userID: fs.user_id,
          handle: fs.handle ?? "",
        });
        const friends = (p.accepted ?? []).map(toFriend);
        const pendingIncoming = (p.pending_incoming ?? []).map(toFriend);
        const pendingOutgoing = (p.pending_outgoing ?? []).map(toFriend);
        const blocked = (p.blocked ?? []).map(toFriend);
        dispatch({
          kind: "friends_loaded",
          friends,
          pendingIncoming,
          pendingOutgoing,
          blocked,
        });
        break;
      }
      case TypePresenceSubscribeAck: {
        // Phase 9.6c: server confirmed our subscribe. Per-id rejected
        // entries (not_a_friend, self, etc) we currently log but don't
        // surface; the friend list reconciliation makes them rare. The
        // useful info -- current presence state for each subscribed user
        // -- arrives via subsequent TypePresence pushes immediately
        // after, so there's nothing to do here for state.
        break;
      }
      case TypePresence: {
        // Phase 9.6c: server push with a friend's aggregated state.
        const pp = f.payload as PresencePayload;
        if (pp && pp.user_id) {
          // 40-4: sound only on a real arrival, and only for a friend we
          // already had a state for. Subscribing makes the server push the
          // whole roster at once, so "no previous state" means this is the
          // seed after a connect -- treating that as everyone coming online
          // would play the sound N times on every reconnect.
          const before = presenceRef.current[pp.user_id];
          if (before !== undefined && before !== "online" && pp.state === "online") {
            notifyRef.current?.play("presence", {
              tabVisible: tabVisibleRef.current,
              userIdle: userIdleRef.current,
              isRelevantSurfaceOpen: false,
            });
            // 115-3: the same transition, same two guards, waves the name
            // in the roster. The sound is a pref of its own and off by
            // default; the wave follows flair instead.
            if (flairWaveRef.current) waveStore.trigger(pp.user_id, Date.now());
          }
          dispatch({
            kind: "presence_set",
            userID: pp.user_id,
            state: pp.state,
            // 92-2: the roster hover card's "last seen". Kept as sent; the
            // card is what decides whether a given value is usable.
            at: pp.at,
          });
        }
        break;
      }
      case TypeFriendEvent: {
        // Phase 9.6a: server-pushed friend lifecycle change.
        // Simplest correct behavior: re-fetch the friend list. The
        // event payload (kind + from_user_id + handle) doesn't carry
        // enough info to surgically update all buckets, and a fresh
        // friend_list is cheap (single SELECT on the server).
        const c = clientRef.current;
        if (c && c.isOpen()) {
          c.send(TypeFriendList, {});
        }
        // 50-2: a received request is the one friend event that asks the
        // viewer to do something; the rest stay quiet (events.ts).
        const p = f.payload as FriendEventPayload;
        if (p && friendEventNotifies(p.kind)) {
          publishNotifyEvent({
            type: "friend_request",
            senderUserID: p.from_user_id,
            senderHandle: p.handle || undefined,
          });
        }
        break;
      }
      // ---- Phase 30 (30-4): voice pushes -----------------------------
      //
      // Occupancy deltas feed the reducer (any member sees who's in the
      // room); ALL voice frames additionally go onto voiceBus so the
      // mounted VoiceCallPanel's VoiceCall can react (tear down a peer on
      // "left", process relayed signals). Signals are imperative events
      // for the live RTCPeerConnection mesh -- they never touch state.
      case TypeVoiceParticipantJoined: {
        const p = f.payload as VoiceParticipantJoinedPayload;
        if (p?.channel_id) {
          // 50-2: only the join that turns an empty room into a call
          // notifies, and only for someone else's join -- read against
          // the roster BEFORE the dispatch below applies this one.
          // Reconnect roster seeding arrives as voice_roster acks, not as
          // join pushes, so this cannot burst on connect.
          const me = userRef.current;
          if (
            me &&
            // 149-4: A DM call rings. The ring replaces the call started notice.
            !channelsRef.current[p.channel_id]?.isDM &&
            voiceCallStarted({
              joinerUserID: p.user_id,
              meID: me.id,
              priorRosterSize: (voiceRostersRef.current[p.channel_id] ?? []).length,
            })
          ) {
            const vch = channelsRef.current[p.channel_id];
            publishNotifyEvent({
              type: "voice",
              senderUserID: p.user_id,
              channelID: p.channel_id,
              senderHandle: vch?.members.find((mem) => mem.userID === p.user_id)?.handle,
              channelName: vch?.name || undefined,
            });
          }
          dispatch({
            kind: "voice_participant_joined",
            channelID: p.channel_id,
            userID: p.user_id,
            deviceID: p.device_id,
          });
        }
        voiceBus.emit(f);
        break;
      }
      case TypeVoiceParticipantLeft: {
        const p = f.payload as VoiceParticipantLeftPayload;
        if (p?.channel_id) {
          dispatch({
            kind: "voice_participant_left",
            channelID: p.channel_id,
            userID: p.user_id,
            deviceID: p.device_id,
          });
        }
        voiceBus.emit(f);
        break;
      }
      case TypeServerNotice: {
        // 46-3: the server is going down (chalkctl update, or a plain
        // restart). Only a hint that the drop about to happen is expected --
        // whether this tab is now stale is decided by the build in the next
        // welcome frame, since a restart onto the SAME build changes nothing.
        const p = f.payload as ServerNoticePayload;
        if (p?.kind === NoticeRestarting) dispatch({ kind: "server_restarting" });
        break;
      }
      case TypeCallRingEnd: {
        // 149-3: the friend answered or declined, or the caller cancelled on
        // another device. onRingEnd ignores an end for another DM or ring.
        const p = f.payload as CallRingEndPayload;
        // 149-4: The same push also dismisses the card here. A decline or an
        // answer on another device of this user ends the incoming ring.
        if (p?.channel_id) {
          setOutgoingRing((prev) => onRingEnd(prev, p));
          setIncomingRing((prev) => onIncomingEnd(prev, p));
        }
        break;
      }
      // 149-4: A friend calls this user. A newer ring replaces the one shown.
      case TypeCallIncoming: {
        const p = f.payload as CallIncomingPayload;
        if (p?.channel_id && p.ring_id) setIncomingRing((prev) => onIncoming(prev, p, Date.now()));
        break;
      }
      case TypeVoicePurged: {
        // 45-1: the last person left the room, so the server destroyed what
        // was typed in it. Nothing to emit on the bus -- this is state, not a
        // media event.
        const p = f.payload as VoicePurgedPayload;
        if (p?.channel_id) {
          dispatch({ kind: "voice_purged", channelID: p.channel_id });
        }
        break;
      }
      case TypeVoiceParticipantState: {
        const p = f.payload as VoiceParticipantStatePayload;
        if (p?.channel_id) {
          dispatch({
            kind: "voice_participant_state",
            channelID: p.channel_id,
            participant: {
              userID: p.user_id,
              deviceID: p.device_id,
              muted: !!p.muted,
              videoOn: !!p.video_on,
              screenOn: !!p.screen_on,
              deafened: !!p.deafened,
            },
          });
        }
        voiceBus.emit(f);
        break;
      }
      case TypeVoiceSignal: {
        // Relayed peer signal (offer/answer/ice). E2E ciphertext payload;
        // only the in-call manager can open it.
        voiceBus.emit(f);
        break;
      }
      default:
        break;
    }
  }

  // --- Side effects driven by state ------------------------------------

  // After connect, fetch the channel list AND the friend list.
  //
  // Phase 9.6e: the friend list send was added here in addition to
  // the channel list. The motivation: friend_event pushes are
  // server-initiated and require an open WS at the moment the
  // event is emitted. If alice was disconnected when bob sent her
  // a friend_request, the server's handleFriendEvent bails
  // (ConnsForUser is empty) and the event is lost forever -- no
  // replay queue. Re-fetching friend_list on every (re)connect
  // closes this race: even if a push was missed, the very next
  // friend_list_ack carries the up-to-date pending buckets.
  //
  // Bonus: this also fixes the "fresh-login user has empty friend
  // list until they open CreateChannelModal" papercut that was
  // present since phase 06.
  useEffect(() => {
    if (state.wsState !== "open" || !state.user) return;
    const c = clientRef.current;
    if (!c) return;
    c.send<ListChannelsPayload>(TypeListChannels, {});
    c.send(TypeFriendList, {}); // Phase 9.6e
    c.send(TypePrefsGet, {}); // Phase 9.7a
    // Reset per-connect bookkeeping. After reconnect the server's
    // hello-time loop re-subscribes from scratch, and we should
    // forget what we'd previously asked for at the protocol layer.
    subscribeSentRef.current = new Set();
    avatarsAskedRef.current = new Set(); // 112-3: re-list pictures on reconnect
    // 115-6: re-read the directory too. A friend's changed avatar frame (or
    // display name) has no push; this is how it reaches you without a reload.
    void refreshDirectory();
    historyRequestedRef.current = new Set();
    markReadSentRef.current = new Map(); // 33-1
    markThreadReadSentRef.current = new Map(); // 42-4
    // 42-10: a fetch_thread lost to the dropped socket is never acked, and its
    // error would come back as a generic sendError on f.Ref carrying no thread
    // id -- so without this the entry wedges that thread shut for the session.
    //
    // ORDER MATTERS: this effect is declared before the thread-fetch effect
    // below, so on a wsState change React runs this reset first and the set is
    // empty when the refetch fires. Moving either past the other silently
    // breaks the reconnect refetch.
    threadFetchInFlightRef.current = new Set();
  }, [state.wsState, state.user?.id]);

  // Phase 9.7b: apply the user's selected theme to the document root.
  // Runs whenever prefs.theme changes (initial load, picker change,
  // or push from another device via prefs_changed). Unknown theme
  // values fall back to the default by removing the attribute.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const theme = state.prefs.theme;
    if (theme && theme !== "green") {
      root.setAttribute("data-theme", theme);
    } else {
      // "green" is the default (no attribute needed). Also handle
      // unset / unknown by removing.
      root.removeAttribute("data-theme");
    }
  }, [state.prefs.theme]);

  // 44-4: microphone tuning and the voice keybinds follow the account. The
  // download direction -- initial prefs, and any change pushed from another
  // device -- folded into the local mic store, which is what the live call,
  // the meter and the hotkeys actually read.
  useEffect(() => {
    if (state.prefs.mic) applyRemoteMicPrefs(state.prefs.mic);
  }, [state.prefs.mic]);

  // The upload direction. Registered only while the socket is open, so an
  // edit made offline stays local rather than being silently dropped -- it
  // still applies to this machine, and the next edit online carries it up.
  // `mic` is a flat top-level pref (like theme, unlike chat), and the dialog
  // always publishes the whole synced object, so the server's shallow JSONB
  // merge is safe.
  useEffect(() => {
    if (state.wsState !== "open") return;
    setMicPrefsPublisher((synced) => {
      const c = clientRef.current;
      if (c?.isOpen()) c.send(TypePrefsSet, { patch: { mic: synced } });
    });
    return () => setMicPrefsPublisher(null);
  }, [state.wsState]);

  // 66-1: seed a browser that has never been used for voice from the account's
  // join default. Gated on prefsLoaded -- seeding writes this machine's state
  // and is one-shot, so doing it from the empty pre-load prefs would lock in
  // the fallback and ignore the setting that arrives a moment later.
  useEffect(() => {
    if (!state.prefsLoaded) return;
    voiceSession.applyAccountJoinDefault(selectJoinMuted(state.prefs));
  }, [state.prefsLoaded, state.prefs.voice]);

  // The server's JSONB merge is shallow, so `voice` has to go up whole: read
  // the current object and write the patch over it, the way the chat prefs do.
  // 111-4: the appearance pref that draws (or does not draw) the channel's
  // pinned header image. Per-device, so it comes from localStorage rather
  // than the account's prefs; the hook follows the picker in this tab and
  // in any other.
  const [
    {
      showChannelBanner,
      showAvatars: showAvatarsPref,
      showRosterAvatars: showRosterAvatarsPref,
      flair,
      flairFlame,
      flairWave,
      flairFrames,
      flairBurstCount,
      flairBurstMinutes,
      seasonal: seasonalPref,
      friendColumns: friendColumnsPref,
      liveBlinkForever,
    },
  ] = useDisplayPrefs();
  // 157-1: The live dots blink for one minute after this client sees a room
  // become occupied. Then they hold still, unless the device pref keeps them
  // blinking. `anyLiveBlinking` drives the one dot of the phone voice tab.
  const liveBlinkingFor = useLiveBlinking(state.voiceRosters, liveBlinkForever);
  const anyLiveBlinking = Object.entries(state.voiceRosters).some(
    ([cid, roster]) => roster.length > 0 && liveBlinkingFor(cid),
  );
  // 129-1: which season it is, re-read once a minute so a tab left open over
  // midnight crosses the edge of a season without a reload. A date in a gap
  // between two seasons has no season, and `season` is then null. 129-12: the
  // scene shows on such a date too, with the neutral scenes. Two gates decide
  // if the scene mounts: this device's switch and the server's switch. The
  // server's switch is unknown until the config has loaded, so nothing shows
  // before then. The third gate, the width of the window, is at the mount.
  const [seasonNow, setSeasonNow] = useState(() => Date.now());
  useEffect(() => {
    // 129-6: the clock ticks once a minute, so the night frame starts
    // within a minute of 18:00. The always-on hours of the scene also start
    // within a minute. Each tick is one render.
    const t = setInterval(() => setSeasonNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  const season = seasonFor(seasonNow);
  const seasonalOn =
    seasonalPref &&
    state.authConfig !== null &&
    state.authConfig.seasonal_decorations !== false;
  // 129-6: the night frame on video tiles. The effect sets an attribute on
  // <html>, and the CSS of the main document uses it. The effect also gives
  // the colours to setNightFrame for the pop-outs and the board, because
  // the stylesheet does not reach their documents.
  const nightSeason = seasonalOn && season !== null && nightFor(season, seasonNow) ? season.id : null;
  useEffect(() => {
    const el = document.documentElement;
    if (nightSeason) el.setAttribute("data-season-night", nightSeason);
    else el.removeAttribute("data-season-night");
    setNightFrame(
      nightSeason === "spooky-season"
        ? { line: "rgba(160, 255, 200, 0.55)", glow: "rgba(126, 255, 176, 0.45)" }
        : null,
    );
  }, [nightSeason]);
  // 112-10: A friend row draws the friend's picture from the DM with that friend.
  // While the roster switch (or flair avatar frames) is on, list the pictures
  // of every two-person DM, not only of the active channel.
  // Each channel is listed once per connection, with the same asked set as the
  // active-channel listing above.
  // If this device never opened a DM, the decrypt waits for the space key of that DM.
  useEffect(() => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    if (!showRosterAvatarsPref && !(flair && flairFrames)) return;
    for (const cid of dmChannelsToList(state.channels, avatarsAskedRef.current)) {
      avatarsAskedRef.current.add(cid);
      c.send<ListAvatarsPayload>(TypeListAvatars, { channel_id: cid }, "lsav-" + cid);
    }
  }, [state.channels, state.wsState, showRosterAvatarsPref, flair, flairFrames]);
  // 115-2: which channels are burning. The hook subscribes only while the
  // flame is on and hands back the same Set at rest, so nothing below
  // re-renders on the store's sweeps. The ref is for the frame handler,
  // which must not close over a render's prefs.
  const flameOn = flair && flairFlame;
  const flairFlameRef = useRef(flameOn);
  flairFlameRef.current = flameOn;
  const flairWaveRef = useRef(flair && flairWave);
  flairWaveRef.current = flair && flairWave;
  const hotChannels = useHotChannels(flameOn, flairBurstCount, flairBurstMinutes);
  useEffect(() => {
    // Off means out: the store must not keep a stale verdict (or a timer)
    // for a reader who no longer wants one.
    if (!flameOn) burstStore.clearAll();
  }, [flameOn]);
  // 115-3: the running waves, one subscription for both rosters.
  const waveOn = flair && flairWave;
  const waves = useWaves(waveOn);
  useEffect(() => {
    if (!waveOn) waveStore.clearAll();
  }, [waveOn]);
  // 111-9: the banner editor, open on one channel at a time. localURL is
  // the just-uploaded file's bytes, so a fresh pin previews instantly
  // instead of round-tripping its own ciphertext back out of the cache;
  // it is revoked when the editor closes.
  const [bannerEditor, setBannerEditor] = useState<{
    channelID: string;
    fresh: boolean;
    layout: BannerLayout;
    localURL: string | null;
  } | null>(null);
  // 111-2/111-13: one upload path for every banner picture -- the file the
  // menu picked, and the cropped picture the editor produces. Downscaled and
  // encrypted under the channel key exactly like a posted image, and it
  // hands back a local object URL so the editor previews the bytes it just
  // sent rather than fetching its own ciphertext back.
  const uploadBannerImage = useCallback(
    async (channelID: string, file: File): Promise<{ id: string; url: string }> => {
      const c = clientRef.current;
      if (!c || !c.isOpen()) throw new Error("not connected");
      const cc = ccRef.current;
      const deviceID = state.user?.device;
      if (!cc || !deviceID) throw new Error("not ready");
      const scaled = await prepareBanner(file);
      // Fail-closed like every other upload: no channel key, no ciphertext
      // leaves the device.
      const res = await uploadAttachment(cc, channelID, deviceID, scaled);
      if (res.kind !== "uploaded") throw new Error("waiting for the channel key");
      return { id: res.ref.id, url: URL.createObjectURL(scaled) };
    },
    [state.user?.device],
  );
  // 112-2: the profile picture. Picking a file opens the same cropper the
  // banner uses -- choosing which square of a photograph is your face is the
  // same question -- and the fan-out happens on apply.
  const [avatarPick, setAvatarPick] = useState<{ url: string } | null>(null);
  const [avatarBusy, setAvatarBusy] = useState<string | null>(null);
  // 112-6: the one-time ask. Shown when this person has no picture anywhere,
  // has a channel to put one in, and has never been asked -- and the answer
  // (either way) is written to account prefs so it is once per person, not
  // once per browser.
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const nudgeInputRef = useRef<HTMLInputElement | null>(null);
  const nudgeShownRef = useRef(false);
  const ownAvatarSet =
    !!state.user?.id && Object.values(state.avatars).some((m) => !!m[state.user!.id]);

  // 116-2: the what's-new note. Shown when the account's read mark is below
  // the newest note, after the same beat as the picture ask, and before it:
  // two questions on one load is a nag, so the picture ask waits for this
  // to close. Closing hides it for the session; only the tick writes prefs.
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const whatsNewDismissedRef = useRef(false);
  const whatsNewRead = parseWhatsNewRead(state.prefs.whatsNewRead);
  const whatsNewUnread = useMemo(() => unreadWhatsNew(whatsNewRead), [whatsNewRead]);
  useEffect(() => {
    if (whatsNewOpen || whatsNewDismissedRef.current) return;
    if (!state.prefsLoaded || !state.user?.id) return;
    if (whatsNewUnread.length === 0) return;
    const t = window.setTimeout(() => setWhatsNewOpen(true), 1500);
    return () => window.clearTimeout(t);
  }, [state.prefsLoaded, state.user?.id, whatsNewUnread, whatsNewOpen]);
  const markWhatsNew = useCallback((read: boolean) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    // Ticked: the newest note is read, and so is everything before it.
    // Unticked (from the about panel): forget the mark, the note returns.
    c.send(TypePrefsSet, { patch: { whatsNewRead: read ? latestWhatsNew() : 0 } });
  }, []);

  useEffect(() => {
    if (nudgeShownRef.current || nudgeOpen) return;
    // prefsLoaded is the gate that matters: without it, a tab that has not
    // yet heard the answer would ask a second time.
    if (!state.prefsLoaded || !state.user?.id) return;
    if (state.prefs.avatarAsked) return;
    if (ownAvatarSet) return;
    // Nothing to fan out to yet, and no feed to see the result in.
    if (Object.keys(state.channels).length === 0) return;
    // 116-1: not on top of the what's-new note, and not before it -- but a
    // note closed unticked is dealt with for this session, and the ask may
    // follow it.
    if (whatsNewOpen || (whatsNewUnread.length > 0 && !whatsNewDismissedRef.current)) return;
    // A beat after the app settles, so it does not race the first paint.
    // 116-1: the "shown" mark is set when the ask actually opens, not when
    // the timer is armed. It used to be set here, and the effect re-runs
    // whenever the channel list changes -- which it does, several times,
    // in the first seconds after a load -- so the cleanup cancelled the
    // timer while the mark stayed set, and the ask never came at all.
    const t = window.setTimeout(() => {
      nudgeShownRef.current = true;
      setNudgeOpen(true);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [
    state.prefsLoaded,
    state.prefs.avatarAsked,
    state.user?.id,
    state.channels,
    ownAvatarSet,
    nudgeOpen,
    whatsNewOpen,
    whatsNewUnread,
  ]);

  const answerNudge = useCallback(() => {
    setNudgeOpen(false);
    const c = clientRef.current;
    if (c && c.isOpen()) c.send(TypePrefsSet, { patch: { avatarAsked: true } });
  }, []);

  // The fan-out. A picture is encrypted under a CHANNEL key, so the same
  // face is uploaded once per channel and pointed at by one set_avatar each.
  // Channels whose key this device does not hold are skipped rather than
  // failed: the upload would block on a key that may never arrive, and the
  // next attempt from a device that has it will cover them.
  const fanOutAvatar = useCallback(
    async (file: File | null) => {
      const c = clientRef.current;
      const cc = ccRef.current;
      const deviceID = state.user?.device;
      if (!c || !c.isOpen() || !cc || !deviceID) {
        setAvatarBusy(null);
        return;
      }
      const channels = Object.values(state.channels);
      let done = 0;
      for (const ch of channels) {
        setAvatarBusy(`${file ? "sending" : "removing"} ${done + 1}/${channels.length}…`);
        try {
          if (!file) {
            c.send<SetAvatarPayload>(TypeSetAvatar, {
              channel_id: ch.id,
              attachment_id: "",
            });
          } else {
            const res = await uploadAttachment(cc, ch.id, deviceID, file);
            if (res.kind !== "uploaded") continue; // no key here yet
            c.send<SetAvatarPayload>(TypeSetAvatar, {
              channel_id: ch.id,
              attachment_id: res.ref.id,
            });
          }
        } catch (err) {
          console.warn("avatar fan-out failed for", ch.id, err);
        }
        done++;
      }
      setAvatarBusy(null);
    },
    [state.channels, state.user?.device],
  );

  const closeBannerEditor = useCallback(() => {
    setBannerEditor((cur) => {
      if (cur?.localURL) URL.revokeObjectURL(cur.localURL);
      return null;
    });
  }, []);
  const voicePrefs = selectVoicePrefs(state.prefs);
  const voicePrefsRef = useRef(voicePrefs);
  voicePrefsRef.current = voicePrefs;
  const sendVoicePrefs = useCallback((patch: Partial<VoicePrefs>) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    c.send(TypePrefsSet, { patch: { voice: { ...voicePrefsRef.current, ...patch } } });
  }, []);

  // Phase 9.6c: keep the presence subscription synchronized with the
  // accepted-friends list. Whenever friends change (after a
  // friend_list_ack lands, or after add/remove), diff against the
  // last-subscribed set and send subscribe / unsubscribe deltas.
  //
  // The ref-stored Set survives across renders so we don't re-send
  // the same subscribe each time the friend list reloads. On
  // disconnect (wsState !== "open") we clear the set so the next
  // reconnect re-subscribes from scratch.
  // Phase 9.6j: track document visibility so "auto" mode can map
  // tab-visible → online and tab-hidden → away. The visible state
  // lives in a ref+state pair so the effect can read the latest
  // value without re-running on every change (we just want to
  // re-trigger when the MODE changes or the WS opens/closes).
  // Phase 11c-2 PR 4: open/closed flag for the channel-members modal.

  const [tabVisible, setTabVisible] = useState<boolean>(
    typeof document === "undefined" ? true : !document.hidden
  );
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onChange = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // 135-6: catch up at once when the page comes back. A phone freezes a
  // page in the background, and the socket can be dead behind an "open"
  // state, or a reconnect can wait on its backoff. nudge() checks or
  // reconnects (ws-client.ts, resume.ts). It runs on desktop too: a laptop
  // that wakes from sleep has the same socket.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nudge = () => clientRef.current?.nudge();
    const onVisible = () => {
      if (!document.hidden) nudge();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) nudge();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", nudge);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", nudge);
    };
  }, []);

  // --- 50-3: banner teardown -------------------------------------------
  //
  // A banner announces something unread. The moment it stops being
  // unread -- read here, read on the phone, the tab brought back to the
  // channel -- the banner is stale, and stale banners are how people
  // learn to ignore them. Cursors sync across devices, so watching local
  // state covers the remote reads too. Closing a tag with no banner
  // behind it is a no-op, so none of this needs to know what was shown.
  useEffect(() => {
    for (const [cid, u] of Object.entries(state.unread)) {
      if (!hasUnread(u)) notifyBanners().closeChannel(cid);
    }
  }, [state.unread]);

  // Thread cursors: any advance means the viewer (on some device) went
  // into that thread; whatever the banner said, they've seen newer.
  const prevThreadSeenRef = useRef<Record<string, number>>({});
  useEffect(() => {
    const prev = prevThreadSeenRef.current;
    for (const [tid, seq] of Object.entries(state.threadSeen)) {
      if (prev[tid] !== seq) notifyBanners().closeThread(tid);
    }
    prevThreadSeenRef.current = state.threadSeen;
  }, [state.threadSeen]);

  useEffect(() => {
    if (state.pendingIncoming.length === 0) notifyBanners().closeFriend();
  }, [state.pendingIncoming]);

  // Coming back to the tab clears the active channel's banner without
  // waiting for the mark_read round-trip.
  useEffect(() => {
    if (tabVisible && state.activeChannelID && !state.parked) {
      notifyBanners().closeChannel(state.activeChannelID);
    }
  }, [tabVisible, state.activeChannelID, state.parked]);

  // 53-1: parking pulls down anything the OS is still showing -- a banner
  // from a second ago would undo the click that just cleared the screen.
  useEffect(() => {
    if (state.parked) notifyBanners().closeAll();
  }, [state.parked]);

  // 45-4: how many threads need you, as of RIGHT NOW rather than as of the
  // last inbox fetch. The sidebar dot and the tab badge both render this, so
  // they cannot disagree about it. See threadsNeedingYouCount for why the
  // server's total is corrected rather than replaced.
  const threadsNeedingYou = useMemo(
    () =>
      threadsNeedingYouCount(
        state.threadInboxUnreadTotal,
        [...state.threadInboxActive, ...state.threadInboxAgedUnread],
        state.threadSeen,
      ),
    [
      state.threadInboxUnreadTotal,
      state.threadInboxActive,
      state.threadInboxAgedUnread,
      state.threadSeen,
    ],
  );

  // 50-7: the unread badge -- "(n) chalk" in the tab title, and the app
  // icon badge where installed as a PWA. In the iOS app, setNativeBadge sends
  // the same count to the app (136-4d), so the icon badge matches the page and
  // clears when things are read. The effect also runs when the page becomes
  // visible (tabVisible), to correct a badge that a push set while the page
  // was in the background. Derived only from read-cursor
  // state and the count of fired reminders (badge.ts), so it clears on its
  // own when things are read on any device or a reminder is snoozed or done.
  // It deliberately ignores DND: silencing interruptions is not the same as
  // hiding what's waiting.
  useEffect(() => {
    const dmChannelIDs = new Set(
      Object.values(state.channels)
        .filter((ch) => ch.isDM)
        .map((ch) => ch.id),
    );
    // 45-3: a voice channel's scratchpad only counts while you are in the room,
    // exactly as the sidebar dot does (countsAsUnread) -- otherwise the tab
    // would carry a number for text that is about to be destroyed.
    const ownID = state.user?.id ?? null;
    const unreadForBadge = Object.fromEntries(
      Object.entries(state.unread).filter(([cid]) => {
        const ch = state.channels[cid];
        if (ch?.channelType !== "voice") return true;
        return (state.voiceRosters[cid] ?? []).some((p) => p.userID === ownID);
      }),
    );
    // 53-5: the tab strip and the taskbar are outside the window, so parking
    // never reached them. With the privacy screen on they report nothing --
    // "(3) chalk" in a screen share says both what this window is and that
    // three people are waiting in it.
    const n = screened
      ? 0
      : badgeCount({
          unread: unreadForBadge,
          dmChannelIDs,
          threadInboxUnreadTotal: threadsNeedingYou,
          pendingIncomingCount: state.pendingIncoming.length,
          firedReminderCount: remindersFired,
        });
    titleController().setCount(n);
    setNativeBadge(n);
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (nav.setAppBadge && nav.clearAppBadge) {
      void (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {
        // Support is feature-detected but can still be policy-refused
        // (e.g. not installed); the title prefix carries the count then.
      });
    }
  }, [
    state.unread,
    state.channels,
    state.voiceRosters,
    state.user?.id,
    threadsNeedingYou,
    state.pendingIncoming,
    remindersFired,
    screened,
    tabVisible,
  ]);

  // 40-4: your own connection coming and going. Both off by default.
  //
  // Driven off transitions, not off the current value, so a re-render
  // can't replay them. The first open is skipped as well: arriving at a
  // working app is not news, and on a cold load the sound would be
  // competing with the page still drawing itself.
  const prevWsStateRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevWsStateRef.current;
    prevWsStateRef.current = state.wsState;
    if (prev === null) return;
    if (prev === state.wsState) return;
    const category =
      state.wsState === "open" ? "connect" : prev === "open" ? "disconnect" : null;
    if (!category) return;
    notifyRef.current?.play(category, {
      tabVisible: tabVisibleRef.current,
      userIdle: userIdleRef.current,
      isRelevantSurfaceOpen: false,
    });
  }, [state.wsState]);

  // 40-2: an AudioContext is born suspended and only resume()s from
  // inside a real user gesture, so the first click or keypress anywhere
  // is what grants sound for the rest of the session. One-shot, and the
  // same shape VoiceSinks uses to recover autoplay-blocked call audio.
  //
  // Until this fires the gate returns "locked" and nothing is queued: a
  // message that arrives before the user has touched the page is silent
  // rather than saved up to play later.
  //
  // 45-4: the same gesture is what IdleDetector.requestPermission() needs, so
  // the two share one listener pair rather than racing for the first click.
  const [hadGesture, setHadGesture] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const unlock = () => {
      notifyRef.current?.unlock();
      setHadGesture(true);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // 41-5: the voice keybinds (push-to-talk / mute / deafen). Installed once for
  // the app's lifetime -- the handlers no-op when nothing is bound, and the
  // session ignores mute/deafen outside a call.
  useEffect(() => installVoiceHotkeys(), []);
  // 135-7: on the phone, the screen stays on during a call, and the call
  // shows on the lock screen with mute, camera, and hang up.
  useEffect(() => {
    if (!zuckerActive) return;
    const offLock = installWakeLock(
      voiceSession,
      navigator as unknown as Parameters<typeof installWakeLock>[1],
      document,
    );
    const offMedia = installMediaSession(
      voiceSession,
      ("mediaSession" in navigator ? navigator.mediaSession : undefined) as unknown as Parameters<typeof installMediaSession>[1],
      typeof MediaMetadata === "function" ? (MediaMetadata as unknown as Parameters<typeof installMediaSession>[2]) : undefined,
      {
        toggleMic: () => voiceSession.toggleMute(),
        toggleCam: toggleCamOrEnable,
        hangUp: () => void voiceSession.leave(),
      },
    );
    return () => {
      offLock();
      offMedia();
    };
  }, [zuckerActive]);

  // 53-3: everything parking has to do to the shell, in one place, so the
  // sidebar row and the boss key cannot drift apart. The reducer takes care of
  // the panes that render messages; what is left is the navigation around them
  // -- the phone sitting on the conversation list.
  const park = useCallback(() => {
    setZuckerScreen("chat");
    dispatch({ kind: "set_parked", parked: true });
  }, []);

  // 53-4: and the way back. Nothing the shell did on the way in needs undoing
  // -- the phone is on its chat screen, which is where the restored
  // conversation belongs -- so this is the panes alone.
  const unpark = useCallback(() => dispatch({ kind: "unpark" }), []);

  // 53-3/53-4: F9 parks from anywhere, including mid-sentence in the composer,
  // and brings the conversation back once its double-tap guard has passed.
  useEffect(
    () => installParkingHotkey({ isParked: () => parkedRef.current, park, unpark }),
    [park, unpark],
  );

  // 33-3: read by mention detection inside handleFrame (see unreadRef).
  tabVisibleRef.current = tabVisible;

  // 33-4: coming back to the tab is the same event as opening the channel --
  // messages piled up while you were away and the mark_read effect is about
  // to clear them. Re-freeze the unread window first so they get a divider.
  // Only on the rising edge; going away must not disturb an existing mark.
  useEffect(() => {
    if (!tabVisible) return;
    dispatch({ kind: "unread_mark_refresh", channelID: activeChannelRef.current });
  }, [tabVisible]);

  // 45-2: auto mode follows activity, not just whether the tab is on screen.
  // The hidden-tab grace period that used to live here is rule 3 of
  // decideIdle, so tab flipping behaves exactly as it did (see idle.ts for
  // why the dot must not move on the visibilitychange itself).
  //
  // The watcher is installed once and owns its own listeners; visibility is
  // pushed in rather than watched twice.
  const [userIdle, setUserIdle] = useState(false);
  const idleWatchRef = useRef<IdleWatch | null>(null);
  useEffect(() => {
    const watch = installIdleWatch((v) => setUserIdle(v.idle));
    idleWatchRef.current = watch;
    return () => {
      idleWatchRef.current = null;
      watch.stop();
    };
  }, []);
  useEffect(() => {
    idleWatchRef.current?.setVisible(tabVisible);
  }, [tabVisible]);
  userIdleRef.current = userIdle;

  // 45-4: the Chromium layer on top -- the only thing that can see input chalk
  // never received. On by default where it exists; the toggle in the profile
  // panel turns it off.
  //
  // Two ways in. An existing grant (a returning visitor, and sticky once chalk
  // is installed) starts on load with no prompt. Otherwise we wait for the
  // first gesture, because requestPermission() needs transient user activation
  // and calling it on a cold page is a guaranteed NotAllowedError -- and
  // because a permission prompt on a page nobody has touched yet is rude.
  const [idlePrefs] = useIdlePrefs();
  const [systemIdlePerm, setSystemIdlePerm] = useState<SystemIdlePermission | null>(null);
  useEffect(() => {
    let live = true;
    void systemIdlePermission().then((p) => {
      if (live) setSystemIdlePerm(p);
    });
    return () => {
      live = false;
    };
  }, []);
  // 104-3: inside the desktop shell the OS clock comes over the preload
  // bridge -- no prompt, every platform -- and it is the ONE system source:
  // IdleDetector stays off so two opinions of one fact never reach setSystem.
  // Same pref, so "notice when you leave the machine" means the same thing
  // in a browser and in the app.
  const desktopIdle = desktopIdlePresent();
  useEffect(() => {
    if (!desktopIdle || !idlePrefs.systemIdle) return;
    const r = startDesktopIdle((s) => idleWatchRef.current?.setSystem(s));
    return () => {
      r?.stop();
      idleWatchRef.current?.setSystem({});
    };
  }, [desktopIdle, idlePrefs.systemIdle]);

  // Collapsed to one boolean on purpose: with the three inputs as separate
  // dependencies, the first click would flip hadGesture under an already-
  // running detector and tear it down to build the same thing again.
  const mayWatchSystemIdle =
    !desktopIdle &&
    idlePrefs.systemIdle &&
    (systemIdlePerm === "granted" || (systemIdlePerm === "prompt" && hadGesture));
  useEffect(() => {
    if (!mayWatchSystemIdle) return;

    let stop: (() => void) | null = null;
    let cancelled = false;
    void startSystemIdle((s) => idleWatchRef.current?.setSystem(s)).then((r) => {
      if (!r.ok) {
        // A block is the browser's answer, not the user's, so the pref stays on
        // and the panel says "blocked" rather than quietly un-ticking itself.
        setSystemIdlePerm(r.permission);
        return;
      }
      if (cancelled) {
        r.stop();
        return;
      }
      stop = r.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
      // Dropping back to "unknown" rather than "active": without the detector
      // we have no idea, and claiming activity would pin the dot to online.
      idleWatchRef.current?.setSystem({});
    };
  }, [mayWatchSystemIdle]);

  // Phase 9.6j: compute the intended presence and send presence_update
  // when it transitions. "intended" is:
  //   - WS not open → offline (server handles via WS close; nothing to send)
  //   - mode=online → online
  //   - mode=away   → away
  //   - mode=auto   → userIdle ? away : online
  //   - mode=auto in the iOS app, page in the background → away
  //     (136-4d: chalkd sends no push to a user with a device online)
  // A manual online or away mode wins over the background rule.
  useEffect(() => {
    if (state.wsState !== "open" || !state.user) {
      if (state.myEffectivePresence !== "offline") {
        dispatch({ kind: "my_effective_presence_set", state: "offline" });
      }
      return;
    }
    const intended = intendedPresence(state.myPresenceMode, userIdle, !tabVisible && iosShellPresent());

    if (intended === state.myEffectivePresence) return;

    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    c.send(TypePresenceUpdate, { state: intended });
    dispatch({ kind: "my_effective_presence_set", state: intended });
  }, [
    state.wsState,
    state.user?.id,
    state.myPresenceMode,
    state.myEffectivePresence,
    userIdle,
    tabVisible,
  ]);

  // 43-6: turning the feature off clears whoever is on screen right now, so
  // the line goes away immediately rather than at the next TTL.
  useEffect(() => {
    if (!typingEnabled) typingStore.clearAll();
  }, [typingEnabled]);

  // 43-7: when we last announced ourselves, per channel. Keyed by channel so
  // the first keystroke after switching pings immediately instead of serving
  // out the previous room's window; cleared on send so the next character
  // does the same.
  const typingSentRef = useRef<Map<string, number>>(new Map());
  const notifyTyping = (active: boolean) => {
    const cid = state.activeChannelID;
    if (!cid) return;
    if (!active) {
      typingSentRef.current.delete(cid);
      return;
    }
    if (!typingEnabled) return;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const now = Date.now();
    const last = typingSentRef.current.get(cid) ?? 0;
    if (now - last < TYPING_PING_MS) return;
    typingSentRef.current.set(cid, now);
    c.send<TypingPayload>(TypeTyping, { channel_id: cid });
  };

  const presenceSubscribedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (state.wsState !== "open") {
      presenceSubscribedRef.current = new Set();
      // Also clear the presence map: an offline-and-back round-trip
      // shouldn't leave stale "online" dots from before the drop.
      dispatch({ kind: "presence_reset" });
      // Same reasoning for typing: names frozen across a drop are worse than
      // none, and over a long one the typist may have left entirely.
      typingStore.clearAll();
      // 115-2: and for the flame -- a room that was burning before the drop
      // is a fact about before the drop.
      burstStore.clearAll();
      return;
    }
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const wantSubs = new Set(state.friends.map((f) => f.userID));
    const have = presenceSubscribedRef.current;
    const toAdd: string[] = [];
    const toRemove: string[] = [];
    wantSubs.forEach((id) => { if (!have.has(id)) toAdd.push(id); });
    have.forEach((id) => { if (!wantSubs.has(id)) toRemove.push(id); });
    if (toAdd.length > 0) {
      c.send<PresenceSubscribePayload>(
        TypePresenceSubscribe,
        { user_ids: toAdd },
      );
    }
    if (toRemove.length > 0) {
      c.send<PresenceUnsubscribePayload>(
        TypePresenceUnsubscribe,
        { user_ids: toRemove },
      );
      // Drop their entries from the local presence map immediately.
      toRemove.forEach((id) => dispatch({ kind: "presence_clear", userID: id }));
    }
    presenceSubscribedRef.current = wantSubs;
  }, [state.wsState, state.friends]);


  // When the active channel changes, fetch history if not yet loaded.
  useEffect(() => {
    const cid = state.activeChannelID;
    if (!cid) return;
    if (state.historyLoaded[cid]) return;
    if (historyRequestedRef.current.has(cid)) return;
    if (state.wsState !== "open") return;
    const c = clientRef.current;
    if (!c) return;
    historyRequestedRef.current.add(cid);
    c.send<FetchHistoryPayload>(TypeFetchHistory, {
      channel_id: cid,
      limit: HISTORY_PAGE_SIZE,
    });
  }, [state.activeChannelID, state.wsState, state.historyLoaded]);

  // 33-3: backfill mention dots for unread channels the user hasn't opened.
  //
  // The mention flag can't be stored or synced -- the server can't see who a
  // message names -- so after a reload or a spell offline the only way to
  // know is to decrypt the unread messages and look. We fetch the same page
  // of history a channel open would fetch (the ack handler does the
  // scanning), which also warms the channel for a fast first switch.
  //
  // Bounded on purpose: group channels only, and only the most recent page.
  // A channel with more than a page of unread messages may miss a mention
  // buried below that window -- an accepted cost of keeping mention data off
  // the server entirely.
  useEffect(() => {
    if (state.wsState !== "open") return;
    const c = clientRef.current;
    if (!c) return;
    for (const cid of state.channelOrder) {
      const ch = state.channels[cid];
      if (!ch || ch.isDM) continue;
      if (!hasUnread(state.unread[cid])) continue;
      if (state.historyLoaded[cid]) continue;
      if (historyRequestedRef.current.has(cid)) continue;
      historyRequestedRef.current.add(cid);
      c.send<FetchHistoryPayload>(TypeFetchHistory, { channel_id: cid, limit: HISTORY_PAGE_SIZE });
    }
  }, [state.wsState, state.channelOrder, state.unread, state.historyLoaded]);

  // When the modal opens for the first time in a session, fetch friends.
  useEffect(() => {
    if (!state.createModalOpen) return;
    if (state.friendsLoaded) return;
    if (state.wsState !== "open") return;
    const c = clientRef.current;
    if (!c) return;
    c.send<FriendListPayload>(TypeFriendList, {});
  }, [state.createModalOpen, state.friendsLoaded, state.wsState]);

  // Phase 09c-2: when InvitesPanel opens, fetch the current list of
  // invites. The reducer's loaded `items` is preserved across closes,
  // so reopening is cheap; we only fetch when items is null (never
  // fetched) OR the user explicitly opened the panel a second time.
  // For simplicity: refetch every open. The endpoint is cheap and
  // the user wants fresh data (someone might have used an invite
  // since they last looked).
  //
  // Also called by the InvitesPanel refresh button. The cancelled
  // flag is local to each call; concurrent invocations are tolerated
  // (last-writer-wins via the reducer; nothing here observes the
  // ordering across two in-flight fetches, and that's fine).
  const refreshInvites = () => {
    dispatch({ kind: "invites_load_start" });
    let cancelled = false;
    listMyInvites()
      .then((items) => {
        if (cancelled) return;
        dispatch({ kind: "invites_load_succeeded", items });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("invites list failed:", err);
        const message = err instanceof ApiError ? err.message :
          err instanceof Error ? err.message : "unknown error";
        dispatch({ kind: "invites_load_failed", message });
      });
    return () => { cancelled = true; };
  };

  useEffect(() => {
    if (state.openPanel !== "invites") return;
    return refreshInvites();
    // refreshInvites closes over dispatch only, which is stable from
    // useReducer. We deliberately don't list it as a dep to avoid
    // re-fetching on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.openPanel]);

  // Phase 09c-2 refresh: ProfilePanel refresh button calls this to
  // re-fetch /api/auth/me so identity fields stay current (e.g. if
  // the user verified an email change in another tab). The actual
  // identity update arrives via the existing auth_me_loaded action;
  // profile_refresh_start/done just drives the spinner.
  const refreshProfile = async () => {
    if (state.profileRefreshing) return;
    dispatch({ kind: "profile_refresh_start" });
    try {
      const me = await fetchMe();
      if (me) {
        dispatch({ kind: "auth_me_loaded", me });
      }
      // If me is null, the session was lost; we don't kick to login
      // from here (the WS or the next gated request will). Refresh
      // just stops spinning.
    } catch (err) {
      console.error("profile refresh failed:", err);
    } finally {
      dispatch({ kind: "profile_refresh_done" });
    }
  };

  // Phase 09c-2: create-invite handler. Called from InvitesPanel
  // submit. Reads the draft from state, fires the POST, dispatches
  // succeed/error. Keep this as a non-effect function (callback)
  // because the user action drives it, not state transition.
  const onCreateInvite = async () => {
    const { email, note, busy } = state.myInvites.createForm;
    if (busy) return;
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedNote = note.trim();
    if (!trimmedEmail) return;
    dispatch({ kind: "invites_create_submit_start" });
    try {
      const invite = await createInviteAPI({
        email: trimmedEmail,
        note: trimmedNote || undefined,
      });
      dispatch({ kind: "invites_create_submit_succeeded", invite });
    } catch (err) {
      if (err instanceof ApiError) {
        dispatch({ kind: "invites_create_submit_error",
          code: err.code, message: err.message });
        return;
      }
      console.error("create invite failed:", err);
      dispatch({ kind: "invites_create_submit_error",
        code: "unknown",
        message: err instanceof Error ? err.message : "unknown error" });
    }
  };

  // Phase 09c-2: revoke-invite handler. Token is the invite's raw
  // base64url-encoded string from the inviteDTO.
  const onRevokeInvite = async (token: string) => {
    dispatch({ kind: "invites_revoke_start", token });
    try {
      await revokeInviteAPI(token);
      dispatch({ kind: "invites_revoke_succeeded", token });
    } catch (err) {
      if (err instanceof ApiError) {
        dispatch({ kind: "invites_revoke_failed",
          token, code: err.code, message: err.message });
        return;
      }
      console.error("revoke invite failed:", err);
      dispatch({ kind: "invites_revoke_failed",
        token,
        code: "unknown",
        message: err instanceof Error ? err.message : "unknown error" });
    }
  };

  // Phase 09c-2: start-email-change handler. Fires when the user
  // submits the change-email form in ProfilePanel.
  const onStartEmailChange = async () => {
    const draft = state.emailChange.draft.trim().toLowerCase();
    if (!draft) return;
    if (state.emailChange.busy) return;
    dispatch({ kind: "email_change_submit_start" });
    try {
      const result = await startEmailChangeAPI(draft);
      dispatch({
        kind: "email_change_submit_succeeded",
        newEmail: result.new_email,
        expiresAt: result.expires_at,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        dispatch({ kind: "email_change_submit_error",
          code: err.code, message: err.message });
        return;
      }
      console.error("email change failed:", err);
      dispatch({ kind: "email_change_submit_error",
        code: "unknown",
        message: err instanceof Error ? err.message : "unknown error" });
    }
  };

  // --- Event handlers --------------------------------------------------

  const onSend = async (
    body: string,
    parentID?: string,
    pending?: PendingAttachment[],
    opts?: { onProgress?: (localID: string, loaded: number, total: number) => void },
  ): Promise<boolean> => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return false;
    const cid = state.activeChannelID;
    if (!cid) return false;
    if (!state.user) return false;

    // Phase 23f (fail-closed): a message is sent ONLY if it can be encrypted.
    // No crypto instance, or no usable channel key, means the send is blocked
    // entirely -- plaintext is never transmitted.
    if (!ccRef.current) return false;

    // 83-2: the frozen send-flow order -- mint id, upload attachments, build,
    // sign, seal, send. The client_msg_id is minted FIRST because it is
    // sealed inside the signed envelope (the replay triple), so nothing
    // about the send can pick it later.
    const deviceID = getOrCreateDeviceId();
    const cmid = randomUuid();
    const localID = "local-" + cmid;

    // 83-5 (order corrected by the edge audit): the rotation-due gate runs
    // BEFORE the attachment uploads, not just before the body seal -- an
    // attachment encrypted in the due window would otherwise be sealed
    // under the key the removed member still holds, which is exactly what
    // the gate exists to prevent. Any member can rotate; the retry backstop
    // below covers a shrink landing after this check.
    if (!(await rotateIfDue(cid))) return false;

    // att-2: upload any pending attachments BEFORE the optimistic append + send
    // frame. Each is encrypted under the channel key, chunk-uploaded over HTTP,
    // then finalized; we carry the ids on the send frame and the refs on the
    // optimistic message (chalkd echo-suppresses our own device, so our own
    // attachments render from these optimistic refs). If any upload blocks on
    // the key or errors, abort the whole send -- nothing half-sent. A key
    // that is "waiting" blocks here exactly as it blocks the body encrypt.
    // att-3: thread per-item upload progress back to the composer tray.
    // 83-2: each upload also returns the ciphertext digests the envelope
    // binds, so a stored blob can't be substituted under the signature.
    const attachmentIDs: string[] = [];
    const attachmentRefs: AttachmentRef[] = [];
    const attachmentBindings: AttachmentBinding[] = [];
    if (pending && pending.length > 0) {
      try {
        for (const p of pending) {
          const res = await uploadAttachment(ccRef.current, cid, deviceID, p.file, {
            onProgress: opts?.onProgress
              ? (loaded, total) => opts.onProgress!(p.localID, loaded, total)
              : undefined,
          });
          if (res.kind !== "uploaded") return false; // "waiting": key vanished mid-send
          // 153-2: a sent message shows its final box at once, with no loading state.
          attControllerRef.current?.rememberMeta(res.ref, res.meta);
          attachmentIDs.push(res.ref.id);
          attachmentRefs.push(res.ref);
          attachmentBindings.push({
            attachmentID: res.ref.id,
            attKeyVersion: res.ref.keyVersion,
            byteLen: res.ref.byteLen,
            ciphertextSha256: res.binding.ciphertextSha256,
            encMetaSha256: res.binding.encMetaSha256,
            encPreviewSha256: res.binding.encPreviewSha256,
          });
        }
      } catch (err) {
        console.error("attachment upload failed; send aborted:", err);
        return false;
      }
    }

    // 83-2: reply binding -- if the parent row carried a verified envelope we
    // hold its signed replay triple + object hash and the reply binds to it;
    // a pre-83 (or unverifiable) parent gets no binding, which the envelope
    // encodes as "not a reply / parent is legacy" (the outer parent_id still
    // threads it).
    let reply: ReplyBinding | null = null;
    if (parentID) {
      const parent =
        (state.messages[cid] ?? []).find((m) => m.id === parentID) ??
        Object.values(state.threadMessages)
          .flat()
          .find((m) => m.id === parentID);
      if (parent?.sigActor && parent.sigScope && parent.sigClientMsgID) {
        reply = {
          parentSender: parent.sigActor,
          parentScope: parent.sigScope,
          parentClientMsgID: parent.sigClientMsgID,
          parentEnvHash: parent.sigObjectHash ? hexToBytes(parent.sigObjectHash) : null,
        };
      }
    }

    // Build -> sign -> seal. "waiting" blocks the send exactly as the
    // pre-83 encrypt did (the composer is also disabled in that state),
    // BEFORE the optimistic append, so nothing is shown that won't be sent.
    const senderTs = Date.now();
    const wseq = nextWseq(deviceID);
    const signAndSeal = () =>
      ccRef.current!.signAndEncryptEnvelope(cid, (keyVersion, fp): MessageEnvelope => ({
        objType: OBJ_MESSAGE,
        channelID: cid,
        keyVersion,
        senderUserID: state.user!.id,
        senderEd25519Fp: fp,
        writerScope: deviceID,
        clientMsgID: cmid,
        senderTs,
        wseq,
        reply,
        bodyText: body,
        attachments: attachmentBindings,
      }));
    let enc: Awaited<ReturnType<typeof signAndSeal>>;
    try {
      enc = await signAndSeal();
    } catch (err) {
      // Edge audit: the canonical encoder THROWS on out-of-format input --
      // above all a pasted body over the frozen 65,536-byte cap (pre-83
      // there was no cap short of the 1 MiB frame). Failing the send
      // beats an unhandled rejection; the composer keeps the draft.
      console.error("send: envelope build failed (body too large?):", err);
      return false;
    }
    if (enc.kind !== "encrypted") return false; // "waiting": blocked until key arrives
    const sendBody = enc.body;
    const sendKeyVersion: number = enc.keyVersion;

    // Phase 08b polish: optimistic-append. chalkd intentionally
    // echo-suppresses the sender device so a smarter SPA can
    // render its own send immediately without double-rendering.
    // We do that here: dispatch the message into local state
    // before the WS frame goes out. The server persists it and
    // fan-outs to *other* members; we never get an echo so no
    // dedup is needed on this device. On full page reload, the
    // server-generated row is loaded via fetch_history (with a
    // different id), and the local-only id is gone since state
    // is fresh -- so no duplicate rendering across sessions.
    //
    // Optimistic seq: max of existing + 1, so the message sorts
    // to the end (where it visually belongs).
    const existing = state.messages[cid] ?? [];
    const nextSeq =
      existing.length === 0
        ? 1
        : Math.max(...existing.map((m) => m.seq)) + 1;
    dispatch({
      kind: "message",
      message: {
        id: localID,
        channelID: cid,
        seq: nextSeq,
        sender: state.user.device,
        // Phase 9.6i: optimistic echo uses our own user_id so the
        // row renders "you" via the same code path as server-pushed
        // messages would.
        senderUserID: state.user.id,
        ts: new Date(),
        body,
        // Phase 10a/10c: thread metadata. parentID is set only when
        // this send is a thread reply (caller passed parentID). The
        // optimistic threadID resolves to parentID for first-replies
        // and inherits otherwise (the server may correct it; we'll
        // accept the server's value when it echoes back).
        parentID,
        threadID: parentID ? (state.openThread?.threadID ?? parentID) : undefined,
        replyCount: 0,
        // att-2: render our own attachments optimistically (no server echo).
        attachments: attachmentRefs.length > 0 ? attachmentRefs : undefined,
        // Idempotency key: the uuid minted at the top of the send (83-2: a
        // BARE uuid now, because it is sealed inside the signed envelope as
        // uuid16). The server echoes it back in the live push so the reducer
        // replaces THIS row (adopting the server id/seq/ts) instead of
        // appending a duplicate when the echo reaches us (e.g. after a
        // reconnect).
        clientMsgID: cmid,
        // 83-2: our own send is signed by construction; stamp the row with
        // the verdict and the signed triple + hash so a reply typed before
        // the echo arrives can already bind to it.
        verify: "verified",
        sigActor: state.user.id,
        sigScope: deviceID,
        sigClientMsgID: cmid,
        sigObjectHash: bytesToHex(enc.objectHash),
      },
    });

    const payload: SendPayload = { channel_id: cid, body: sendBody, key_version: sendKeyVersion };
    if (parentID) payload.parent_id = parentID;
    if (attachmentIDs.length > 0) payload.attachment_ids = attachmentIDs;
    payload.client_msg_id = cmid;
    // 83-5: the send carries a ref so a rotation_required rejection can be
    // matched to THIS send and retried once under the rotated key -- same
    // envelope triple (nothing persisted), re-signed, re-sealed. The user's
    // send stays one action.
    const ref = "send-" + cmid;
    sendChannelRef.current.set(ref, cid);
    pendingSendsRef.current.set(ref, async () => {
      const ch = channelsRef.current[cid];
      if (!ch || !ccRef.current) return;
      if (!(await rotateChannelKeyFor(cid, ch.memberIDs, ch.currentKeyVersion))) return;
      const again = await signAndSeal();
      if (again.kind !== "encrypted") return;
      c.send(TypeSend, { ...payload, body: again.body, key_version: again.keyVersion }, ref);
    });
    c.send(TypeSend, payload, ref);
    return true;
  };

  const onCreateChannel = (name: string, isDM: boolean, memberIDs: string[], voice: boolean, group?: string, ttlSecs?: number, shortName?: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const payload: CreateChannelPayload = {
      name,
      is_dm: isDM,
      member_ids: memberIDs,
    };
    // 106-3: the abbreviation, omitted when blank so the payload stays
    // byte-compatible with pre-106 servers.
    if (shortName && shortName.trim()) payload.short_name = shortName.trim();
    // 30-4: only stamp channel_type when it's a voice room -- omitting it
    // keeps the payload byte-compatible with older servers for text channels.
    if (voice) payload.channel_type = "voice";
    // 80-12: an ephemeral room. Voice-only by the modal's construction; the
    // server clamps the TTL to its cap and answers with the absolute expiry.
    if (voice && ttlSecs && ttlSecs > 0) payload.ttl_secs = ttlSecs;
    // 54-2: same rule for the group -- omit the default so the payload is
    // unchanged for callers that don't group (the DM path passes nothing).
    if (group && group !== DEFAULT_GROUP) payload.group_name = group;
    c.send(TypeCreateChannel, payload, "create-" + Date.now());
  };

  // 80-14: arm the countdown only while an ephemeral room exists, at 1 Hz
  // inside its last hour and minutely beyond -- a self-re-arming timeout,
  // never a per-row interval (which would re-render the roster every second
  // for permanent channels too).
  useEffect(() => {
    const expiries = Object.values(state.channels)
      .map((c) => c.expiresAt)
      .filter((n): n is number => n != null);
    if (expiries.length === 0) return;
    const soonest = Math.min(...expiries);
    let t = 0;
    const arm = () => {
      setCountdownNow(Date.now());
      t = window.setTimeout(arm, countdownTickMs(soonest - Date.now()));
    };
    arm();
    return () => window.clearTimeout(t);
  }, [state.channels]);

  // ---- 80-12: guest magic links (ephemeral rooms) ----------------------
  //
  // The modal is dumb; these callbacks own the frames and the crypto. The
  // mint derives everything from a fresh secret (crypto/guest-link.ts),
  // wraps the CURRENT space key to the derived guest identity under a
  // reserved uuid, parks the public halves on the server, and hands back
  // the one-time URL. exportKeyForMint returning null is the ordering
  // trap: no link may exist before the room's key does.
  const listGuestInvites = async () => {
    const c = clientRef.current;
    const channelID = state.activeChannelID;
    if (!c || !c.isOpen() || !channelID) throw new Error("not connected");
    const ack = await c.request<EphemeralInviteListPayload, EphemeralInviteListAckPayload>(
      TypeEphemeralInviteList,
      { channel_id: channelID },
    );
    return { invites: ack.invites ?? [], maxGuests: ack.max_guests ?? 0 };
  };

  const mintGuestInvite = async (label: string) => {
    const c = clientRef.current;
    const cc = ccRef.current;
    const channelID = state.activeChannelID;
    if (!c || !c.isOpen() || !cc || !channelID) throw new Error("not connected");
    const m = await mintGuestLink();
    const guestID = crypto.randomUUID();
    // 82-7: the wrap is signed by this user, and the link fragment carries the
    // public half so the guest can check it. The space key never leaves
    // ChannelCrypto -- a caller holding plaintext key material is a caller who
    // could wrap it unsigned.
    const minted = await cc.wrapKeyForGuest(channelID, guestID, m.identity.x25519Public);
    if (!minted) {
      throw new Error("this room's key isn't ready yet — wait a moment and try again");
    }
    const ack = await c.request<EphemeralInviteMintPayload, EphemeralInviteMintAckPayload>(
      TypeEphemeralInviteMint,
      {
        channel_id: channelID,
        lookup: guestB64(guestHexToBytes(m.lookupHex)),
        guest_user_id: guestID,
        x25519_pub: guestB64(m.identity.x25519Public),
        ed25519_pub: guestB64(m.identity.ed25519Public),
        self_sig: guestB64(m.identity.selfSig),
        key_version: minted.version,
        wrap_suite: minted.wrap.suite,
        wrap_blob: guestB64(minted.wrap.blob),
        label: label || undefined,
      },
    );
    return {
      url: buildJoinURL(location.origin, m, minted.ownerEd25519Pub),
      expiresAt: ack.expires_at,
    };
  };

  const revokeGuestInvite = async (lookup: string) => {
    const c = clientRef.current;
    const channelID = state.activeChannelID;
    if (!c || !c.isOpen() || !channelID) throw new Error("not connected");
    await c.request<EphemeralInviteRevokePayload>(TypeEphemeralInviteRevoke, {
      channel_id: channelID,
      lookup,
    });
  };

  // 148-2: Sends ephemeral_end for the room in endRoom. On success the dialog
  // closes. On failure the dialog stays open and shows the error.
  const confirmEndRoom = async () => {
    const c = clientRef.current;
    if (!endRoom) return;
    if (!c || !c.isOpen()) {
      setEndRoomError("not connected");
      return;
    }
    setEndRoomBusy(true);
    setEndRoomError(null);
    try {
      await c.request<EphemeralEndPayload>(TypeEphemeralEnd, {
        channel_id: endRoom.channelID,
      });
      setEndRoom(null);
    } catch (e) {
      setEndRoomError(e instanceof Error ? e.message : String(e));
    } finally {
      setEndRoomBusy(false);
    }
  };

  // --- Render ----------------------------------------------------------

  // ---- Phase 9.6a: friend management callbacks ---------------------
  //
  // Each callback dispatches a UI state update + sends the
  // appropriate WS frame. For the "add" flow we first do a
  // /api/users/lookup to resolve the username to a UUID, then
  // send friend_request. On any error we surface it inline in
  // the panel.
  //
  // The server pushes a friend_event back over the WS on each
  // lifecycle change, which our handleFrame() converts into a
  // friend_list re-fetch — so we don't need to optimistically
  // mutate local state.

  const handleFriendAddSubmit = async () => {
    const input = state.friendsPanel.addInput.trim();
    if (input.length < 3) {
      dispatch({
        kind: "friends_add_failed",
        error: "username must be at least 3 characters",
      });
      return;
    }
    dispatch({ kind: "friends_add_start" });
    try {
      const target = await lookupUser(input);
      if (!target) {
        dispatch({
          kind: "friends_add_failed",
          error: `no user named "${input}"`,
        });
        return;
      }
      const c = clientRef.current;
      if (!c || !c.isOpen()) {
        dispatch({
          kind: "friends_add_failed",
          error: "not connected; try again in a moment",
        });
        return;
      }
      c.send(TypeFriendRequest, { to_user_id: target.user_id });
      // The server will respond with a friend_request_ack (which we
      // currently ignore) and push a friend_event to the recipient.
      // We mark the add as succeeded here on the assumption the
      // request landed; the FriendsPanel will see the new outgoing
      // entry after the friend_list re-fetch.
      dispatch({ kind: "friends_add_succeeded" });
      // Trigger a friend_list re-fetch right away so the new
      // outgoing request shows up without waiting for a server push.
      c.send(TypeFriendList, {});
    } catch (err) {
      dispatch({
        kind: "friends_add_failed",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // 59-1: add straight from the server directory — the user_id is
  // already known, so no username lookup roundtrip. Same re-fetch
  // pattern as accept/decline: the directory row's "add" flips to
  // "pending" once the friend_list_ack lands.
  const handleFriendAddByID = (userID: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendRequest, { to_user_id: userID });
    c.send(TypeFriendList, {});
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendAccept = (userID: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendAccept, { from_user_id: userID });
    c.send(TypeFriendList, {});
    // The ack/event will trigger another re-fetch; pendingActionUserID
    // is cleared by friends_action_done dispatched from the eventual
    // re-fetch handler. For now, clear it after a short delay so the
    // button doesn't stay disabled forever if the ack is silent.
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendDecline = (userID: string) => {
    // Used for both: declining an incoming request AND cancelling
    // your own outgoing request. The server's handleFriendDecline
    // accepts both party roles.
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendDecline, { from_user_id: userID });
    c.send(TypeFriendList, {});
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendRemove = (userID: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendRemove, { user_id: userID });
    c.send(TypeFriendList, {});
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendBlock = (userID: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendBlock, { user_id: userID });
    c.send(TypeFriendList, {});
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendUnblock = (userID: string) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    dispatch({ kind: "friends_action_start", userID });
    c.send(TypeFriendUnblock, { user_id: userID });
    c.send(TypeFriendList, {});
    setTimeout(() => dispatch({ kind: "friends_action_done", userID }), 800);
  };

  const handleFriendsRefresh = () => {
    const c = clientRef.current;
    if (c && c.isOpen()) c.send(TypeFriendList, {});
  };

  // ---- Phase 9.6b: click-friend-in-roster handler ---------------------
  //
  // Either opens the existing DM with this friend, or creates one
  // on the fly. The reducer's dm_pending_set + channel_added wiring
  // takes care of auto-activating the channel once it lands. Returns the
  // channel id when a DM was activated synchronously, null otherwise (64-1:
  // the Zuckermode friends list flips to the chat screen right away in that
  // case; the pending path flips via the dm_pending effect once the channel
  // lands).
  const handleFriendClickInRoster = (friendUserID: string): string | null => {
    // 1. Existing DM? Activate it directly.
    const ownID = state.user?.id ?? state.me?.userID ?? null;
    if (ownID) {
      for (const id of state.channelOrder) {
        const ch = state.channels[id];
        if (!ch || !ch.isDM) continue;
        if (ch.memberIDs.length !== 2) continue;
        const otherID = ch.memberIDs.find((m) => m !== ownID);
        if (otherID === friendUserID) {
          dispatch({ kind: "set_active_channel", channelID: ch.id });
          return ch.id;
        }
      }
    }
    // 2. No DM yet — send create_channel and stash the friend's
    //    user_id so we auto-activate when the channel_added lands.
    //
    // Phase 9.6h: the server validates name as 1-80 chars after
    // trim, regardless of is_dm. Synthesize a name from the
    // friend's handle so the request validates. The stored name
    // is never shown to users (displayName() overrides DM
    // channels to render as "@handle" from the members list), so
    // we just need something stable and non-empty.
    const c = clientRef.current;
    if (!c || !c.isOpen()) return null;
    const friend = state.friends.find((f) => f.userID === friendUserID);
    const dmName = friend && friend.handle
      ? "dm-" + friend.handle
      : "dm-" + friendUserID.slice(-8);
    dispatch({ kind: "dm_pending_set", userID: friendUserID });
    onCreateChannel(dmName, true, [friendUserID], false);
    return null;
  };

  // ---- Phase 09d-2d: backfill `me` after URL-driven registration ---
  //
  // AuthGate fetches /api/auth/me only when authStage is
  // "bootstrapping". After the URL-driven flows (invite registration,
  // admin bootstrap), state transitions through other stages straight
  // to "authed" without ever returning to bootstrapping, so `me`
  // stays null. The StatusBar's user menu requires `!!me`, so the
  // trigger button never appears until a page reload.
  //
  // This effect backfills `me` whenever we land in authed without
  // it. The `me === null` guard prevents loops (once me is set the
  // effect's body skips).
  useEffect(() => {
    if (state.authStage !== "authed") return;
    if (state.me !== null) return;
    let cancelled = false;
    fetchMe()
      .then((me) => {
        if (cancelled) return;
        if (me) {
          dispatch({ kind: "auth_me_loaded", me });
        }
        // If me is null, the session has somehow gone; the next
        // gated request will surface the issue. We don't kick to
        // login from here because the WS welcome path will catch
        // it if the cookie is genuinely invalid.
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("auth me backfill failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [state.authStage, state.me]);

  // 92-5: profile display names for the hover cards, from the server
  // directory (auth/display-names.ts explains why from there). The directory
  // deliberately omits the caller, so our own name is merged in from `me` --
  // otherwise your own messages would be the one place in the feed whose card
  // has no display-name line.
  // Everyone a card could name right now: the roster, plus the open
  // channel's members. Someone who joined the server after the first fetch is
  // an id the map has never seen, which is what makes it fetch again.
  const ownUserIDForNames = state.user?.id ?? state.me?.userID ?? null;
  const cardUserIDs = useMemo(() => {
    const ids = new Set<string>();
    for (const f of state.friends) {
      if (f.userID && f.userID !== ownUserIDForNames) ids.add(f.userID);
    }
    const ch = state.activeChannelID
      ? state.channels[state.activeChannelID]
      : undefined;
    for (const m of ch?.members ?? []) {
      if (m.userID && m.userID !== ownUserIDForNames) ids.add(m.userID);
    }
    return ids;
  }, [state.friends, state.channels, state.activeChannelID, ownUserIDForNames]);
  const directoryNames = useDisplayNames(
    state.authStage === "authed",
    cardUserIDs,
  );
  const displayNames = useMemo(() => {
    const ownName = state.me?.displayName ?? "";
    if (!ownUserIDForNames || ownName === "") return directoryNames;
    return { ...directoryNames, [ownUserIDForNames]: ownName };
  }, [directoryNames, ownUserIDForNames, state.me?.displayName]);

  // ---- Phase 09d-2b: admin route + popstate listener ---------------
  //
  // Two responsibilities:
  //
  //   1. On mount AND whenever me changes, reconcile state.route
  //      with the URL. If the URL is /admin and the user is an
  //      admin, dispatch route_to_admin. If the URL is /admin and
  //      the user is NOT an admin, replace the URL with / and
  //      stay on chat. If the URL is /, ensure state.route is
  //      "chat".
  //
  //   2. Listen for popstate. The browser's back/forward buttons
  //      fire popstate; we update state.route to match the new
  //      location. (pushState alone doesn't fire popstate, so
  //      programmatic navigation needs an explicit dispatch.)
  //      On the phone, usePhoneHistory also listens for popstate. It
  //      handles the layers. This listener handles the route.
  useEffect(() => {
    const isAdmin = state.me?.role === "admin";
    const path = window.location.pathname;
    if (path === "/admin") {
      if (isAdmin) {
        if (state.route !== "admin") {
          dispatch({ kind: "route_to_admin" });
        }
      } else {
        // Non-admin landed on /admin (URL-typed, refreshed after
        // demotion, etc.). Bounce back to / silently.
        window.history.replaceState({}, "", "/");
        if (state.route !== "chat") {
          dispatch({ kind: "route_to_chat" });
        }
      }
    } else if (state.route !== "chat") {
      dispatch({ kind: "route_to_chat" });
    }

    function onPopState() {
      const isAdmin2 = state.me?.role === "admin";
      if (window.location.pathname === "/admin" && isAdmin2) {
        dispatch({ kind: "route_to_admin" });
      } else {
        dispatch({ kind: "route_to_chat" });
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.me?.role]);

  // Phase 09b sub-step 5b: auth gate. Before the user is logged in
  // (or until /me bootstrap completes), render the auth flow instead
  // of the chat UI. Once authStage flips to "authed", the chat UI
  // renders. The WS connect effect above is gated on authStage too
  // so we don't open a WS until the user is authenticated.
  if (serverPinWall) {
    return (
      <ServerPinWall
        wall={serverPinWall}
        onTrust={async () => {
          await pinServerKey(serverPinWall.seenPub, "repin");
          setServerPinWall(null);
          clientRef.current?.start();
        }}
      />
    );
  }

  if (state.authStage !== "authed") {
    return (
      <>
      <DemoStrip reviewMode={state.authConfig?.review_mode ?? false} />
      <AuthGate
        authStage={state.authStage}
        authConfig={state.authConfig}
        registration={state.registration}
        registrationResult={state.registrationResult}
        login={state.login}
        me={state.me}
        inviteContext={state.inviteContext}
        verifyEmailChange={state.verifyEmailChange}
        adminClaimUsername={state.adminClaimUsername}
        dispatch={dispatch}
      />
      </>
    );
  }

  // Phase 22c-3c: once authed and the WS is open, ensure this device has
  // the user's encryption identity before showing the chat. While checking,
  // fall through to the chat (which itself waits on wsState); only when we
  // positively need setup do we render the screen.
  // 31-9: hard-cutover migration gate. Renders BEFORE the identity gate:
  // a pre-cutover user must enroll password+TOTP before anything else.
  if (
    state.authStage === "authed" &&
    state.me &&
    state.me.authV2Enrolled === false &&
    !authV2Done
  ) {
    return <MigrationScreen onDone={() => setAuthV2Done(true)} />;
  }

  if (identityGate === "unsupported") {
    return <UnsupportedBrowserScreen />;
  }

  if (
    state.authStage === "authed" &&
    state.wsState === "open" &&
    state.user &&
    identityGate === "needs-setup" &&
    clientRef.current
  ) {
    return (
      <IdentitySetupScreen
        userID={state.user.id}
        transport={clientRef.current}
        onReady={() => setIdentityGate("ready")}
      />
    );
  }

  // Phase 09d-2b: if the route is "admin" AND the user is an
  // admin, render the moderation panel instead of the chat UI.
  // Non-admins are bounced by the effect above; reaching this
  // branch as a non-admin would be a bug, but defensively render
  // the chat UI anyway.
  if (state.route === "admin" && state.me?.role === "admin") {
    return (
      <AdminPanel
        state={state.adminPanel}
        ownUserID={state.me?.userID ?? null}
        authConfig={state.authConfig} // 129-3
        dispatch={dispatch}
        onBackToChat={() => {
          // 135-3: if the current entry is the admin entry, go back to the
          // entry below it. Then a later back does not open the admin page
          // again. If the current entry is not the admin entry, replace it
          // with the chat URL.
          if ((window.history.state as { admin?: boolean } | null)?.admin) window.history.back();
          else window.history.replaceState({ chalkDepth: historyDepth(window.history.state) }, "", "/");
          dispatch({ kind: "route_to_chat" });
        }}
      />
    );
  }

  const activeChannel = state.activeChannelID
    ? state.channels[state.activeChannelID]
    : null;
  // 149-5: True while the active DM shows its call view in place of its chat.
  // The conditions are: desktop, an active DM, this device in the call of that
  // DM, and dmStage naming that DM.
  const showDMStage =
    !isMobile &&
    !!activeChannel?.isDM &&
    railChannelID === activeChannel.id &&
    dmStage === activeChannel.id;
  // 149-5: Selects a channel. For a DM it also opens the call view. The rail,
  // the header recording button, and the Ctrl+Shift+V shortcut use it.
  const jumpToCall = (id: string) => {
    dispatch({ kind: "set_active_channel", channelID: id });
    if (state.channels[id]?.isDM) setDMStage(id);
  };
  // 130-4: True if the active room has an expiry and the user created it.
  // The header button and the row in the members panel both use it.
  const isTemporaryRoomOwner =
    !!activeChannel &&
    activeChannel.expiresAt != null &&
    activeChannel.createdBy === (state.user?.id ?? "");

  // 149-3: The label and the tooltip of the DM call button. "open the call"
  // means this user is in the call of the active DM and the chat shows.
  // 149-5: "show the chat" means the call view shows. "join the call" means
  // the friend is already in the call. Otherwise the label is "call".
  const dmCallLabel = !activeChannel
    ? "call"
    : railChannelID === activeChannel.id
      ? showDMStage
        ? "show the chat"
        : "open the call"
      : (state.voiceRosters[activeChannel.id] ?? []).length > 0
        ? "join the call"
        : "call";

  // 149-3: Starts a call to the friend of the active DM. The caller joins the
  // call first and waits in it, and then sends `call_ring`. If the friend is
  // already in the call, the caller only joins, and the server reports the
  // ring as answered. If the join or the ring request fails, the ring state
  // becomes "failed".
  const startDMCall = async () => {
    const ch = activeChannel;
    const c = clientRef.current;
    if (!ch || !ch.isDM || !state.user || !c || !c.isOpen()) return;
    if (outgoingRing?.phase === "ringing") return;
    const friendWaiting = (state.voiceRosters[ch.id] ?? []).length > 0;
    try {
      await voiceSession.join({
        channelID: ch.id,
        channelName: displayName(ch, state.user.id),
        selfUserID: state.user.id,
        selfDeviceID: state.user.device,
        client: clientRef,
        cc: ccRef,
      });
      // 149-5: Starting a call opens the call view.
      setDMStage(ch.id);
      if (friendWaiting) {
        if (zuckerActive) setCallView(ch.id);
        return;
      }
      const ack = await c.request<CallRingPayload, CallRingAckPayload>(TypeCallRing, {
        channel_id: ch.id,
      });
      setOutgoingRing(ringStarted(ack));
    } catch {
      setOutgoingRing(ringFailed(ch.id));
    }
  };

  // 149-3: Gives up a ringing call. It clears the ring state, sends
  // `call_ring_cancel` so the devices of the friend stop ringing, and leaves
  // the call. It does nothing if the ring is not ringing.
  const cancelDMCall = () => {
    const ring = outgoingRing;
    if (ring?.phase !== "ringing") return;
    setOutgoingRing(null);
    void clientRef.current
      ?.request<CallRingRefPayload>(TypeCallRingCancel, {
        channel_id: ring.channelID,
        ring_id: ring.ringID,
      })
      .catch(() => {});
    if (railChannelID === ring.channelID) void voiceSession.leave();
  };

  // 149-4: Accept the incoming ring. Open the DM, join the call unless this
  // device is already in it, and open the call view on the phone.
  const acceptIncoming = async () => {
    const ring = incomingRing;
    const ch = ring ? state.channels[ring.channelID] : undefined;
    setIncomingRing(null);
    if (!ring || !ch || !state.user) return;
    dispatch({ kind: "set_active_channel", channelID: ch.id });
    dispatch({ kind: "unread_mark_refresh", channelID: ch.id });
    if (zuckerActive) setZuckerScreen("chat");
    if (railChannelID !== ch.id) {
      await voiceSession.join({
        channelID: ch.id,
        channelName: displayName(ch, state.user.id),
        selfUserID: state.user.id,
        selfDeviceID: state.user.device,
        client: clientRef,
        cc: ccRef,
      });
    }
    // 149-5: Accepting a call opens the call view.
    setDMStage(ch.id);
    if (zuckerActive) setCallView(ch.id);
  };

  // 149-4: Decline the incoming ring. Close the card and send call_decline.
  const declineIncoming = () => {
    const ring = incomingRing;
    if (!ring) return;
    setIncomingRing(null);
    void clientRef.current
      ?.request<CallRingRefPayload>(TypeCallDecline, {
        channel_id: ring.channelID,
        ring_id: ring.ringID,
      })
      .catch(() => {});
  };

  // 148-4: Opens the "End this room now?" confirmation for the active room.
  // The header end button and the members panel button both call it.
  const openEndRoom = () => {
    if (!activeChannel) return;
    setEndRoomError(null);
    setEndRoom({
      channelID: activeChannel.id,
      name: displayName(activeChannel, state.user?.id ?? null),
    });
  };

  // 42-8: lookup maps for the inbox panel, built once here rather than scanned
  // per row -- the same discipline MessageList's handleByUser follows. The inbox
  // spans channels, so it cannot reuse the active channel's roster. 61-2: the
  // search panel spans channels the same way and shares the maps. 87-4: the
  // reminders panel shares them too. A reminder for a channel that is not in
  // the maps shows "channel not available".
  const panelChannelNames: Record<string, string> = {};
  const panelHandles: Record<string, string> = {};
  if (
    state.openPanel === "threads" ||
    state.openPanel === "search" ||
    state.openPanel === "reminders"
  ) {
    for (const id of state.channelOrder) {
      const ch = state.channels[id];
      if (ch) panelChannelNames[id] = displayName(ch, state.user?.id ?? null);
    }
    for (const id of state.channelOrder) {
      for (const m of state.channels[id]?.members ?? []) {
        if (m.handle) panelHandles[m.userID] = m.handle;
      }
    }
  }
  // 47-8: every decrypted line this client holds per inbox thread, so the
  // filter can match inside a thread rather than only on the one-line previews
  // a row carries. Sources are merged and deduped: threadMessages (live pushes
  // cache replies there even for never-opened threads, and opening a thread
  // loads the rest) plus replies sitting in the channel history cache. Newest
  // first, head last -- bestMatchLine and the preview fallback both want an
  // actual reply to win over the head.
  const threadInboxLines: Record<string, ThreadLine[]> = {};
  if (state.openPanel === "threads") {
    for (const r of [...state.threadInboxAgedUnread, ...state.threadInboxActive]) {
      const lines: ThreadLine[] = [];
      const seenIDs = new Set<string>();
      const cached = state.messages[r.channelID] ?? [];
      const replies = [
        ...(state.threadMessages[r.threadID] ?? []),
        ...cached.filter((m) => m.parentID === r.threadID),
      ].sort((a, b) => b.seq - a.seq);
      for (const m of replies) {
        if (m.deleted || seenIDs.has(m.id)) continue;
        seenIDs.add(m.id);
        lines.push({ senderUserID: m.senderUserID || undefined, body: m.body });
      }
      // The row's own decrypted preview of the newest reply, when that reply
      // is not in either cache (e.g. a channel not opened this session).
      if (
        r.lastReplyBody &&
        !r.lastReplyDeleted &&
        !lines.some((l) => l.body === r.lastReplyBody)
      ) {
        lines.unshift({ senderUserID: r.lastReplySenderUserID, body: r.lastReplyBody });
      }
      const head = cached.find((m) => m.id === r.threadID);
      if (head && !head.deleted) {
        lines.push({ senderUserID: head.senderUserID || undefined, body: head.body, head: true });
      } else if (r.headBody && !r.headDeleted) {
        lines.push({ senderUserID: r.headSenderUserID, body: r.headBody, head: true });
      }
      threadInboxLines[r.threadID] = lines;
    }
  }
  // Phase 10a: hide replies from the main channel feed. They'll
  // be visible inside the thread panel once 10c lands. Until then,
  // they're in the cache but not rendered. We keep the full list
  // in state so 10c can pull from it directly without re-fetching.
  const allActiveMessages = state.activeChannelID
    ? state.messages[state.activeChannelID] ?? []
    : [];
  const activeMessages = allActiveMessages.filter((m) => !m.parentID);

  // 55-1: scroll-up pagination. oldestLoadedSeq comes from the UNFILTERED
  // list -- a page of pure replies moves it even though no visible row
  // changed, and MessageList uses exactly that movement to know a page
  // landed. Seq 0 rows are local echoes still waiting for the server.
  const oldestLoadedSeq = allActiveMessages.find((m) => m.seq > 0)?.seq ?? null;
  const onLoadOlder = () => {
    const cid = state.activeChannelID;
    const c = clientRef.current;
    if (!cid || !c || !c.isOpen()) return;
    if (state.historyComplete[cid]) return;
    if (olderInFlightRef.current.has(cid)) return;
    if (oldestLoadedSeq === null) return; // initial page still in flight
    olderInFlightRef.current.add(cid);
    c.send<FetchHistoryPayload>(TypeFetchHistory, {
      channel_id: cid,
      before_seq: oldestLoadedSeq,
      limit: HISTORY_PAGE_SIZE,
      // 55-2: replies would be filtered out of the feed anyway; without
      // this a page in a thread-heavy channel advances almost nothing.
      // An old server ignores the flag and the filter above handles the
      // replies -- strictly the 55-1 behaviour, nothing breaks.
      heads_only: true,
    });
  };

  // Phase 09b sub-step 5b: logout handler. Fires the server-side
  // session delete, then dispatches auth_logged_out to flip the SPA
  // back to LoginScreen. Errors are logged but we proceed with the
  // client-side teardown regardless — the user wants out either way.
  const handleLogout = async () => {
    try {
      await logoutAPI();
    } catch (err) {
      console.error("logout API call failed:", err);
    }
    clearLocalSession(false);
  };

  // 161-3: the server deleted the account, and with it the sessions and the
  // cookie. So this handler makes no logout call. It clears the local session
  // and also forgets the keys of the account.
  const handleAccountDeleted = () => clearLocalSession(true);

  // 161-3: the local teardown that logout and an account deletion share. If
  // forgetAccount is true, it also deletes the identity of this user and all
  // cached space keys from IndexedDB, because the account no longer exists.
  // Logout keeps them.
  const clearLocalSession = (forgetAccount: boolean) => {
    if (forgetAccount) {
      if (state.user?.id) {
        void clearIdentity(state.user.id).catch((err) =>
          console.error("clear identity failed:", err),
        );
      }
      void clearSpaceKeys().catch((err) => console.error("clear space keys failed:", err));
    }
    // Phase 9.6f: clear the localStorage device_id so the next
    // sign-in (potentially a different user on this browser) gets
    // a fresh device identity. Avoids inheriting the previous
    // user's devices row on the server.
    clearDeviceId();
    // att-2: wipe the cached attachment ciphertext on logout (hygiene + frees
    // disk; the cache is ciphertext, but clearing keeps logout a clean teardown
    // alongside the device id, mirroring the space-key cache intent).
    void clearAttachmentCache().catch((err) =>
      console.error("clear attachment cache failed:", err),
    );
    // 92-5: the directory is a session-lifetime cache in a module, not in
    // reducer state, so the reset below does not reach it. Drop it here or
    // the next account signing in on this browser inherits it.
    resetDisplayNames();
    // 65-7: the server row went with the session. Drop the browser
    // subscription too, so the next account does not inherit it.
    void dropBrowserSubscription().catch((err) =>
      console.error("drop push subscription failed:", err),
    );
    // 87-2: the local set holds previews in plaintext. The sealed blob on the
    // server restores it at the next login. A change not yet uploaded is lost.
    if (state.user?.id) clearReminders(state.user.id);
    clearPlace(); // 143-2
    setPlace(null);
    dispatch({ kind: "auth_logged_out" });
  };

  // Phase 10c: when a thread is opened, fetch its replies. The "open_thread"
  // action sets openThread synchronously; this effect picks it up and sends
  // fetch_thread. The ack arrives as a separate frame handled in the main WS
  // receive loop.
  //
  // 42-10: it fires on every open, on reconnect, and on returning to the tab,
  // not just the first open. It used to be gated on state.threadLoaded, which
  // is never cleared, so a thread was fetched once per session and thereafter
  // only grew by live pushes -- and a phone that backgrounds the tab kills the
  // socket, so replies that land in that window are never pushed either. The
  // panel stayed frozen while the feed's "N replies" line, refreshed by the
  // reconnect history page, went on showing a newer reply than the panel held.
  //
  // Cheap by the same argument the thread inbox makes for refetching on every
  // panel open (below): one <=50-row frame per user gesture, no timer, no poll.
  //
  // No loading flash: threadLoaded stays true across the round trip and
  // "thread_loaded" merges by id rather than replacing, so the replies already
  // on screen stay there while the answer is in flight.
  useEffect(() => {
    if (!state.openThread || !tabVisible) return;
    const { channelID, threadID } = state.openThread;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    if (threadFetchInFlightRef.current.has(threadID)) return;
    threadFetchInFlightRef.current.add(threadID);
    c.send(TypeFetchThread, { channel_id: channelID, thread_id: threadID });
  }, [
    state.openThread?.threadID,
    state.openThread?.channelID,
    state.wsState,
    tabVisible,
  ]);

  // 42-4: threadSeen is no longer loaded from or written to localStorage. It
  // hydrates from history rows (each head carries this viewer's cursor) and
  // stays in sync through mark_thread_read / thread_read_state, so it now
  // follows the user across devices instead of being stranded per browser.

  // Phase 10d: if a reply arrives while the matching thread panel is
  // open, immediately mark it as seen. This keeps the badge at 0 for
  // a thread the user is currently watching. We detect "panel is
  // open for this thread" by comparing state.openThread.threadID
  // against state.threadMessages[tid] tail.
  useEffect(() => {
    if (!state.openThread) return;
    const tid = state.openThread.threadID;
    const replies = state.threadMessages[tid] ?? [];
    if (replies.length === 0) return;
    const maxSeq = replies.reduce((mx, r) => (r.seq > mx ? r.seq : mx), 0);
    if (maxSeq > (state.threadSeen[tid] ?? 0)) {
      dispatch({ kind: "thread_seen_bump", threadID: tid, seq: maxSeq });
    }
  }, [state.openThread?.threadID, state.threadMessages, state.threadSeen]);

  // 33-1: looking at a channel marks it read. Fires on channel switch and
  // on each new message that lands while it's open.
  //
  // Gated on tab visibility: a chalk tab left open in the background must
  // not silently clear the unread dot the user is meant to see on their
  // phone. Returning to the tab re-runs this (tabVisible is a dependency)
  // and marks read then.
  //
  // No local state is optimistically updated here -- the cursor only moves
  // when mark_read_ack comes back with the server's clamped value, which
  // keeps this device's view identical to what the others are told.
  // 53-1: parked is the same argument as a hidden tab -- the channel is still
  // the active one, but nobody is reading it, so its dot stays.
  // 64-8: so is Zuckermode's list screen. The last-open channel stays active
  // underneath it, and without this gate every message that arrived while
  // the user sat on the list was silently marked read -- no badge on its
  // row, no divider on re-entry.
  useEffect(() => {
    const cid = state.activeChannelID;
    if (!cid || !tabVisible || state.parked) return;
    if (zuckerActive && zuckerScreen === "list") return;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const u = state.unread[cid];
    if (!hasUnread(u)) return;
    // The cursor stays behind until the ack lands, so any unrelated state
    // change in that window would re-run this effect and re-send. Track
    // what we've already asked for instead.
    if ((markReadSentRef.current.get(cid) ?? 0) >= u.lastSeq) return;
    markReadSentRef.current.set(cid, u.lastSeq);
    c.send<MarkReadPayload>(TypeMarkRead, { channel_id: cid, seq: u.lastSeq });
  }, [state.activeChannelID, state.unread, state.wsState, tabVisible, state.parked, zuckerActive, zuckerScreen]);

  // 42-4: looking at a THREAD marks it read, durably. Same discipline as the
  // channel effect above: gated on tab visibility so a background tab can't
  // silently clear a badge the user is meant to see elsewhere, guarded by an
  // in-flight ref because the cursor stays behind until the ack lands, and no
  // optimistic write here -- thread_read_state carries the server's clamped
  // value to this device and every other one.
  //
  // The local threadSeen bump from open_thread / thread_seen_bump still makes
  // the badge feel instant; this is what makes it survive a reload and reach
  // the user's other devices.
  useEffect(() => {
    if (!state.openThread || !tabVisible) return;
    const { channelID, threadID } = state.openThread;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const replies = state.threadMessages[threadID] ?? [];
    if (replies.length === 0) return;
    const maxSeq = replies.reduce((mx, r) => (r.seq > mx ? r.seq : mx), 0);
    if (maxSeq <= 0) return;
    if ((markThreadReadSentRef.current.get(threadID) ?? 0) >= maxSeq) return;
    markThreadReadSentRef.current.set(threadID, maxSeq);
    c.send<MarkThreadReadPayload>(TypeMarkThreadRead, {
      channel_id: channelID,
      thread_id: threadID,
      seq: maxSeq,
    });
  }, [
    state.openThread?.threadID,
    state.openThread?.channelID,
    state.threadMessages,
    state.wsState,
    tabVisible,
  ]);

  // 49-2: filename for an attachment-only thread head. A text body always
  // wins as the title; when there is none, the head's single attachment gets
  // its meta decrypted (local AES on a tiny blob, no network) so the panel
  // can say "image: cat.png" instead of a bare "[image]". Keyed by ref id:
  // stale entries from a previously opened thread are simply never matched.
  const [headMetaName, setHeadMetaName] = useState<{ refID: string; name: string } | null>(null);
  const openThreadParent = state.openThread
    ? (state.messages[state.openThread.channelID] ?? []).find(
        (m) => m.id === state.openThread!.threadID,
      )
    : undefined;
  useEffect(() => {
    const ot = state.openThread;
    const p = openThreadParent;
    const att = attControllerRef.current;
    if (!ot || !p || p.deleted || !att) return;
    if (threadTitle(p.body) !== null) return; // text wins; meta not needed
    const refs = p.attachments ?? [];
    if (refs.length !== 1) return; // multi-attachment heads keep the count label
    const ref = refs[0]!;
    // Not a dep on purpose: this guard only stops re-decrypting when the
    // parent object churns (history merges rebuild the list), and the set
    // below must not re-trigger the effect.
    if (headMetaName?.refID === ref.id) return;
    let cancelled = false;
    void att.decryptMeta(ot.channelID, ref).then((meta) => {
      if (!cancelled && meta?.name) setHeadMetaName({ refID: ref.id, name: meta.name });
    });
    return () => {
      cancelled = true;
    };
  }, [state.openThread?.threadID, openThreadParent]);

  // 49-1: "show message" -- the feed row the thread panel asked to jump to,
  // plus the head's seq so the backfill below knows when to stop looking.
  // Cleared by the MessageList once the flash has run, or on navigation.
  const [flashMessage, setFlashMessage] = useState<{
    channelID: string;
    messageID: string;
    seq: number | null;
  } | null>(null);
  const flashPagesRef = useRef(0);

  useEffect(() => {
    // Navigating away cancels the jump; a flash in a channel you left is
    // just a stale scroll waiting to happen.
    setFlashMessage((f) => (f && f.channelID !== state.activeChannelID ? null : f));
  }, [state.activeChannelID]);
  // 79-7: On a phone, the channel stays active under the list. The effect
  // above does not fire when the reader goes back to the list. The feed
  // unmounts, and its cleanup cancels the 1600 ms timer that clears the
  // target. The target stayed armed, and re-entry centered the old row. Clear
  // the target when the list shows.
  useEffect(() => {
    if (zuckerActive && zuckerScreen === "list") setFlashMessage(null);
  }, [zuckerActive, zuckerScreen]);

  // 49-1: the jump target can be older than the loaded history window (the
  // feed loads the newest 50). Page backwards with before_seq -- the reducer's
  // history_loaded merges by id, so each ack just grows the window -- until
  // the row is present, we have paged past where its seq says it must be
  // (deleted so hard even the tombstone is gone), or a sanity cap trips.
  const flashList = flashMessage ? state.messages[flashMessage.channelID] : undefined;
  useEffect(() => {
    const f = flashMessage;
    if (!f) {
      flashPagesRef.current = 0;
      return;
    }
    const list = flashList ?? [];
    if (list.some((m) => m.id === f.messageID)) {
      flashPagesRef.current = 0;
      return;
    }
    // Seq 0 rows are local echoes still waiting for the server; the list is
    // kept seq-ascending by the reducer.
    const real = list.filter((m) => m.seq > 0);
    if (real.length === 0) return; // initial history fetch still in flight
    const oldest = real[0]!.seq;
    if (f.seq !== null && oldest <= f.seq) {
      setFlashMessage(null);
      return;
    }
    if (flashPagesRef.current >= 20) {
      // ~1000 messages of crawling is enough; give up quietly.
      setFlashMessage(null);
      return;
    }
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    flashPagesRef.current += 1;
    c.send<FetchHistoryPayload>(TypeFetchHistory, {
      channel_id: f.channelID,
      before_seq: oldest,
      limit: HISTORY_PAGE_SIZE,
    });
  }, [flashMessage, flashList]);

  // 87-4: the jump of a reminder row. If the channel is not in state.channels
  // (the user left it, or it is gone), the function returns, and the row keeps
  // its disabled jump button. Otherwise it closes the panel, switches to the
  // channel if it is not the active one, and sets flashMessage. That is the path
  // of the search panel, so the crawl above loads older history pages until the
  // message is present, 20 pages at most. A fired reminder is also marked
  // done. A pending reminder stays.
  const onJumpReminder = (r: Reminder) => {
    if (!state.channels[r.channelID]) return;
    dispatch({ kind: "close_panel" });
    if (r.firedAt !== null) onDoneReminder(r);
    // 87-8: a parked view shows no feed. set_active_channel also ends the
    // parked state, so the jump sends it for the active channel too.
    if (r.channelID !== state.activeChannelID || state.parked) {
      dispatch({ kind: "set_active_channel", channelID: r.channelID });
    }
    setFlashMessage({ channelID: r.channelID, messageID: r.messageID, seq: r.seq });
  };
  // 87-6: a click on a reminder banner. A reminder whose channel is gone has
  // no message to show, so the click opens the Reminders panel.
  jumpReminderRef.current = (reminderID: string) => {
    if (!remindersUID) return;
    const r = loadReminders(remindersUID).find((x) => x.id === reminderID);
    if (!r || r.doneAt !== null) return;
    if (!state.channels[r.channelID]) {
      dispatch({ kind: "open_panel", panel: "reminders" });
      return;
    }
    // 87-8: after a push, the reminder can be due and not yet fired here.
    // The jump then counts as the fire, so onJumpReminder marks it done.
    const now = Date.now();
    onJumpReminder(r.firedAt === null && r.dueAt <= now ? { ...r, firedAt: now } : r);
    setZuckerScreen("chat");
  };

  // 61-2: a clicked search result. close_panel is explicit because
  // set_active_channel deliberately leaves openPanel alone. Replies never
  // render in the main feed (the !parentID filter), so a reply result opens
  // its thread instead of flashing -- open_thread_from_inbox switches channel
  // and opens the thread in one action, same as the inbox rows. Feed results
  // ride the 49-1 flash; the row is guaranteed present (it was searched out
  // of state.messages), so the backfill crawl above is a no-op.
  const onOpenSearchResult = (m: Message) => {
    dispatch({ kind: "close_panel" });
    if (m.parentID && m.threadID) {
      dispatch({
        kind: "open_thread_from_inbox",
        channelID: m.channelID,
        threadID: m.threadID,
      });
      return;
    }
    if (m.channelID !== state.activeChannelID) {
      dispatch({ kind: "set_active_channel", channelID: m.channelID });
    }
    setFlashMessage({ channelID: m.channelID, messageID: m.id, seq: m.seq });
  };

  // 61-3: the deep-search crawl. One at a time, explicit start only. The
  // progress object outlives the crawl (phase done/stopped/error) so the
  // panel can report how it ended; the abort controller does not -- a null
  // ref is what "nothing running" means.
  const [deepSearch, setDeepSearch] = useState<{
    channelID: string;
    progress: DeepSearchProgress;
  } | null>(null);
  const deepAbortRef = useRef<AbortController | null>(null);

  const stopDeepSearch = () => deepAbortRef.current?.abort();

  const startDeepSearch = () => {
    const cid = state.activeChannelID;
    const c = clientRef.current;
    if (!cid || !c || !c.isOpen()) return;
    // Nothing to crawl: the store already reaches the channel's beginning.
    if (state.historyComplete[cid]) return;
    if (deepAbortRef.current) return;
    const ctrl = new AbortController();
    deepAbortRef.current = ctrl;
    setDeepSearch({
      channelID: cid,
      progress: { scanned: 0, undecryptable: 0, oldestTS: null, phase: "running" },
    });
    void runDeepSearch<Message>({
      startBeforeSeq: oldestLoadedSeq,
      signal: ctrl.signal,
      // request() correlates the ack by ref and settles it directly -- these
      // pages never reach the global fetch_history_ack handler, so the
      // scrollback guards and its page-size-50 completion inference stay
      // untouched. The timeout covers the one hole in request(): a waiter is
      // never rejected if the socket dies under it.
      fetchPage: async (beforeSeq, limit) => {
        if (!c.isOpen()) throw new Error("connection lost");
        const ack = await withTimeout(
          c.request<FetchHistoryPayload, FetchHistoryAckPayload>(TypeFetchHistory, {
            channel_id: cid,
            before_seq: beforeSeq,
            limit,
          }),
          DEEP_PAGE_TIMEOUT_MS,
        );
        return decryptAll((ack.messages ?? []).map(wireToMessage));
      },
      // The same merge scrollback uses: by id, re-sorted, historyComplete
      // raise-only. An open search panel re-filters over state.messages, so
      // results stream in with no extra wiring. The 33-3 mention scan on the
      // shared ack path is deliberately skipped -- these rows are old
      // history, not unread.
      onPage: (messages, complete) => {
        dispatch({ kind: "history_loaded", channelID: cid, messages, complete });
      },
      onProgress: (progress) => setDeepSearch({ channelID: cid, progress }),
    }).finally(() => {
      if (deepAbortRef.current === ctrl) deepAbortRef.current = null;
    });
  };

  // Closing the panel or leaving the crawled channel cancels the crawl: the
  // pages already merged stay (they are ordinary history), but nobody is
  // watching the progress any more and the next open starts clean.
  useEffect(() => {
    if (state.openPanel !== "search") {
      deepAbortRef.current?.abort();
      setDeepSearch((d) => (d ? null : d));
    }
  }, [state.openPanel]);
  useEffect(() => {
    if (deepSearch && deepSearch.channelID !== state.activeChannelID) {
      deepAbortRef.current?.abort();
      setDeepSearch(null);
    }
  }, [state.activeChannelID, deepSearch?.channelID]);
  useEffect(() => () => deepAbortRef.current?.abort(), []);

  // 42-8: fetch the inbox once per connect. A small page, and NO decryption on
  // this path, so it only costs what the dot needs -- connect stays cheap.
  useEffect(() => {
    if (state.wsState !== "open" || !state.user) return;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    inboxPagingRef.current = false;
    c.send<ThreadInboxPayload>(TypeThreadInbox, { limit: 25 });
  }, [state.wsState, state.user?.id]);

  // 42-8: opening the panel refetches a bigger page. Cheap, and it means the
  // list is current rather than as of connect.
  useEffect(() => {
    if (state.openPanel !== "threads") return;
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    inboxPagingRef.current = false;
    c.send<ThreadInboxPayload>(TypeThreadInbox, { limit: 50 });
  }, [state.openPanel]);

  // 42-8: a live reply arrived for a thread we hold no row for, so the client
  // cannot know whether it concerns us -- only the server can. Debounced hard:
  // a busy channel would otherwise refetch per message.
  useEffect(() => {
    if (!state.threadInboxStale) return;
    const t = window.setTimeout(() => {
      const c = clientRef.current;
      if (!c || !c.isOpen()) return;
      inboxPagingRef.current = false;
      c.send<ThreadInboxPayload>(TypeThreadInbox, { limit: 50 });
    }, 30_000);
    return () => window.clearTimeout(t);
  }, [state.threadInboxStale]);

  // 45-3: a thread cursor moved, so re-sync the server's total behind it.
  //
  // threadsNeedingYouCount already corrects that total for every row this
  // client holds, which is what makes the dot clear the instant a thread is
  // read. This is for the threads it does NOT hold rows for -- involved and
  // unread beyond the page we fetched -- where only the server can recount.
  //
  // Debounced, and only when the server thinks something is unread: a thread
  // you are watching bumps its cursor per arriving reply, and channel history
  // hydrates cursors on every channel you open.
  useEffect(() => {
    if (state.threadInboxUnreadTotal === 0) return;
    const t = window.setTimeout(() => {
      const c = clientRef.current;
      if (!c || !c.isOpen()) return;
      inboxPagingRef.current = false;
      c.send<ThreadInboxPayload>(TypeThreadInbox, { limit: 50 });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [state.threadSeen]);

  // 42-8: decrypt the previews, per channel, as each channel's key settles.
  //
  // Two-phase by design: the rows are already on screen from metadata, and this
  // fills in the bodies. The problem it solves is specific -- a preview from a
  // channel we have not opened this session has no settled key, so
  // decryptForChannel would take the deferred branch and block for keyWaitMs (8s)
  // before rendering a placeholder anyway. warmChannelKey settles it first,
  // READ-ONLY: unlike ensureChannelKey it does not bootstrap or rewrap for other
  // members, which across forty channels would be a request and write storm to
  // render forty one-line previews.
  //
  // Bounded three ways: only channels with a row still awaiting plaintext, at
  // most KEY_WARM_CONCURRENCY in flight, and one KEY warm per channel per
  // session.
  //
  // 42-9: the pass is driven by the ROWS, not by which channels have been
  // warmed. That distinction is load-bearing: rows arrive as ciphertext every
  // time, and refetches are routine (opening the panel, reading a thread, a
  // reply to a thread we hold no row for). Gating on the channel left every
  // row a later refetch delivered -- a new thread, a thread whose newest reply
  // moved -- on its skeleton for the rest of the session, because the channel
  // it belongs to had been warmed an hour earlier.
  useEffect(() => {
    if (state.openPanel !== "threads") return;
    const cc = ccRef.current;
    if (!cc) return;

    const rows = [...state.threadInboxActive, ...state.threadInboxAgedUnread];
    // A tombstoned preview needs no key: the row renders from the flag.
    const needsPreview = (r: ThreadInboxRow): boolean =>
      (r.headBody === undefined && r.headDeleted !== true) ||
      (r.lastReplyBody === undefined && r.lastReplyDeleted !== true);
    const pending = Array.from(
      new Set(rows.filter(needsPreview).map((r) => r.channelID)),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    const KEY_WARM_CONCURRENCY = 4;
    // 48-5: "warmed" must only stick once a channel's previews actually made
    // it to a dispatch. This run's channels that never got there -- cancelled
    // mid-flight by an effect re-run (panel-open refetch ack, "load more",
    // the 30s stale refetch) or failed outright -- get their mark rolled
    // back so a later run retries them instead of leaving the rows on the
    // skeleton forever.
    const completed = new Set<string>();
    const warmedHere = new Set<string>();

    const decryptChannel = async (channelID: string) => {
      try {
        // The wrap fetch is the expensive half and keeps its once-per-channel
        // bound; decrypting rows against a key we already hold is cheap, and
        // is what has to run again whenever a refetch brings fresh ciphertext.
        if (!inboxWarmedRef.current.has(channelID)) {
          inboxWarmedRef.current.add(channelID);
          warmedHere.add(channelID);
          await cc.warmChannelKey(channelID, state.channels[channelID]?.memberIDs ?? []);
        }
        if (cancelled) return;
        const previews: Record<string, { headBody?: string; lastReplyBody?: string }> = {};
        for (const r of rows) {
          if (r.channelID !== channelID || !needsPreview(r)) continue;
          const cipher = inboxCipherRef.current.get(r.threadID);
          if (!cipher) continue;
          // Tombstones short-circuit exactly as decryptAll does: an empty body
          // under a tombstone must render a placeholder, not a failed decrypt.
          const head = cipher.headDeleted
            ? "[message deleted]"
            : cipher.headBody
              ? await cc.decryptForChannel(channelID, cipher.headKeyVersion, cipher.headBody)
              : undefined;
          const reply = cipher.lastReplyDeleted
            ? "[message deleted]"
            : cipher.lastReplyBody
              ? await cc.decryptForChannel(
                  channelID,
                  cipher.lastReplyKeyVersion,
                  cipher.lastReplyBody,
                )
              : undefined;
          previews[r.threadID] = { headBody: head, lastReplyBody: reply };
        }
        if (cancelled) return;
        if (Object.keys(previews).length > 0) {
          // One dispatch per channel, so the panel fills in visibly instead of
          // in one late blob, and a slow channel never holds up the others.
          dispatch({ kind: "thread_inbox_previews", channelID, previews });
        }
        completed.add(channelID);
      } catch (err) {
        console.error("thread inbox: preview warm failed for", channelID, err);
        inboxWarmedRef.current.delete(channelID);
      }
    };

    void (async () => {
      for (let i = 0; i < pending.length; i += KEY_WARM_CONCURRENCY) {
        if (cancelled) return;
        await Promise.all(pending.slice(i, i + KEY_WARM_CONCURRENCY).map(decryptChannel));
      }
    })();

    return () => {
      cancelled = true;
      // Only this run's own marks: a channel warmed by an earlier run that
      // finished is still warm, whatever happens to this one.
      for (const cid of warmedHere) {
        if (!completed.has(cid)) inboxWarmedRef.current.delete(cid);
      }
    };
  }, [state.openPanel, state.threadInboxActive, state.threadInboxAgedUnread, ccReady]);

  // 62-7: Zuckermode's preview decrypt pass -- the thread-inbox loop above,
  // one level up: the channel listing stashed each channel's newest-message
  // ciphertext (zuckerCipherRef); this settles keys READ-ONLY and decrypts
  // one preview per channel, filling rows in as each key lands. Gated on the
  // mode being active so only opted-in users pay for it, and bounded the
  // same three ways (stashed channels only, KEY_WARM_CONCURRENCY in flight,
  // once per stashed seq -- the list-ack handler clears the warmed mark when
  // a reconnect re-stashes a newer message).
  useEffect(() => {
    if (!zuckerActive || !ccReady) return;
    const cc = ccRef.current;
    if (!cc) return;

    const pending = Array.from(zuckerCipherRef.current.keys()).filter(
      (cid) => !zuckerWarmedRef.current.has(cid),
    );
    if (pending.length === 0) return;
    for (const cid of pending) zuckerWarmedRef.current.add(cid);

    let cancelled = false;
    const KEY_WARM_CONCURRENCY = 4;
    // 48-5 discipline: a mark only sticks once the preview made it to a
    // dispatch; cancelled or failed channels roll back so a later run
    // retries them instead of leaving rows preview-less forever.
    const completed = new Set<string>();

    const decryptChannel = async (channelID: string) => {
      try {
        const cipher = zuckerCipherRef.current.get(channelID);
        if (!cipher) {
          completed.add(channelID);
          return;
        }
        // Tombstones short-circuit as decryptAll does; the reducer renders
        // the deleted preview from the flag either way.
        let plain: string;
        if (cipher.deleted) {
          plain = "[message deleted]";
        } else {
          await cc.warmChannelKey(channelID, state.channels[channelID]?.memberIDs ?? []);
          if (cancelled) return;
          plain = await cc.decryptForChannel(channelID, cipher.keyVersion, cipher.body);
        }
        if (cancelled) return;
        dispatch({
          kind: "channel_preview",
          channelID,
          seq: cipher.seq,
          preview: previewText(plain),
        });
        completed.add(channelID);
      } catch (err) {
        console.error("zucker: preview warm failed for", channelID, err);
        zuckerWarmedRef.current.delete(channelID);
      }
    };

    void (async () => {
      for (let i = 0; i < pending.length; i += KEY_WARM_CONCURRENCY) {
        if (cancelled) return;
        await Promise.all(pending.slice(i, i + KEY_WARM_CONCURRENCY).map(decryptChannel));
      }
    })();

    return () => {
      cancelled = true;
      for (const cid of pending) {
        if (!completed.has(cid)) zuckerWarmedRef.current.delete(cid);
      }
    };
    // state.channelOrder changes identity on every channels_loaded, which is
    // exactly when the stash gains entries worth (re)warming.
  }, [zuckerActive, ccReady, state.channelOrder]);

  // 47-5: nick colors outside the message feed (roster, voice occupants,
  // members panel). Same resolver the feed uses, so a name reads identically
  // everywhere; null means "no tint", including when coloring is switched off.
  const nickHueForHandle = (handle: string): number | null => {
    const chat = selectChatPrefs(state.prefs);
    return resolveNickHue({
      enabled: chat.userColorsEnabled,
      own: false,
      handle,
      selfHue: chat.selfColorHue,
      userHues: chat.userHues,
    });
  };
  const ownNickHue = selectChatPrefs(state.prefs).userColorsEnabled
    ? selectChatPrefs(state.prefs).selfColorHue
    : null;

  // 64-12: the back gesture moves the conversation and the composer, which
  // are separate grid children -- so the offset rides on the shell and the
  // rule inside applies it to both. The classes gate the transform: without
  // them a resting translateX(0) would turn .chalk-main into a containing
  // block for the message menu it holds.
  const shellStyle = [
    // 33-4: drives the sidebar grid column. Omitted on mobile, where the
    // the sidebar is not mounted (135-2) and has no grid column.
    isMobile ? null : `--chalk-sidebar-w:${sidebarWidth}px`,
    chatSwipe.offset !== null ? `--chalk-swipe-x:${chatSwipe.offset}px` : null,
  ]
    .filter(Boolean)
    .join(";");

  // 135-8: the sidebar (desktop) and the phone row sheet both call these
  // three functions. They moved here from the Sidebar props.
  const setChannelGroupPref = (channelID: string, group: string | null) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const current = selectRosterPrefs(state.prefs);
    // Rebuild keeping only channels still in the roster, so
    // overrides for channels you've since left don't pile up in
    // prefs forever. Whole roster object over the wire, as always.
    const next: Record<string, string> = {};
    for (const [id, g] of Object.entries(current.groupOverrides)) {
      if (state.channels[id]) next[id] = g;
    }
    if (group === null) delete next[channelID];
    else next[channelID] = group;
    c.send(TypePrefsSet, { patch: { roster: { ...current, groupOverrides: next } } });
  };
  const updateChannelMeta = (channelID: string, patch: { name?: string; shortName?: string }) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const payload: UpdateChannelPayload = { channel_id: channelID };
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.shortName !== undefined) payload.short_name = patch.shortName;
    c.send<UpdateChannelPayload>(TypeUpdateChannel, payload, "upch-" + Date.now());
  };
  const setChannelHiddenPref = (channelID: string, mode: HideMode | null) => {
    const c = clientRef.current;
    if (!c || !c.isOpen()) return;
    const current = selectRosterPrefs(state.prefs);
    const next = pruneHidden(
      current.hidden,
      Object.values(state.channels),
      lastSeqOfChannel,
    );
    if (mode === null) {
      delete next[channelID];
    } else if (mode === "always") {
      next[channelID] = { mode: "always" };
    } else {
      const ch = state.channels[channelID];
      // The watermark is the newest message as of right now; the
      // channel returns as soon as something lands past it.
      next[channelID] = { mode: "untilNew", seq: ch ? lastSeqOfChannel(ch) : 0 };
    }
    c.send(TypePrefsSet, { patch: { roster: { ...current, hidden: next } } });
  };

  return (
    <div
      /* 53-5: chalk-app--screened blurs every direct child except the parked
         pane itself -- see theme.css. The class is all this side of it: what
         gets covered is a CSS question, and answering it there is what makes a
         surface added later covered by default rather than by remembering. */
      class={`chalk-app chalk-app--phase08b ${state.openThread ? "chalk-app--thread-open" : ""} ${railOn ? "chalk-app--rail" : ""} ${zuckerActive ? "chalk-app--zucker" : ""} ${zuckerActive && zuckerScreen === "list" ? "chalk-app--zucker-list" : ""} ${backBySwipe ? "chalk-app--back-by-swipe" : ""} ${chatSwipe.offset !== null ? "chalk-app--swiping" : ""} ${chatSwipe.settling ? "chalk-app--swiping-settle" : ""} ${screened ? "chalk-app--screened" : ""}`}
      style={shellStyle || undefined}
    >
      {/* 135-2: the audio of a call. It must stay the first child of this
          element and must not depend on isMobile or the layout. A remount
          creates new <audio> elements in the middle of a call, and a tablet
          or a desktop window that resizes can cross the 767px breakpoint. */}
      <VoiceSinks
        key="voice-sinks"
        onJumpToChannel={jumpToCall}
      />
      {/* 139-1: position: fixed, so it takes no grid area. */}
      <DemoStrip reviewMode={state.authConfig?.review_mode ?? false} />
      <header class="chalk-header">
        <div class="chalk-header-left">
          <div class="chalk-brand">
            <Logo />
            <h1>chalk</h1>
            {/* 39-1: which build this is, linking to its changelog. Hidden on
                mobile by CSS -- the header is already tight there, and the
                profile panel carries the same link. */}
            <VersionLink version={state.serverVersion} commit={state.serverCommit} />
            {/* 131-9: The live indicator while you are in a voice room. It
                shows on desktop only, like the version badge, because the
                phone header is tight. A click goes back to the room. */}
            {railChannelID && !isMobile && (
              <button
                type="button"
                class="chalk-rec-btn"
                onClick={() => jumpToCall(railChannelID)}
                title={`in ${state.channels[railChannelID]?.name ?? "voice"} · back to the room (Ctrl+Shift+V)`}
                aria-label="back to the voice room"
                data-testid="header-rec"
              >
                <RecIndicator blinking={liveBlinkingFor(railChannelID)} />
              </button>
            )}
          </div>
        </div>
        {/* 129-9: the scene for the season, in the empty middle of the header
            between the brand and the status bar. It mounts only on a wide
            screen. At 767 px and below only about 30 px of middle remains, so
            the header shows no scene on a phone. A phone on its side also
            counts as a phone here (145-1). 129-12: on a date in no
            season, `season` is null and the neutral scenes show.
            129-10: in the always-on hours the scene stays up
            without a break. A second row for the scene in the header
            would change the height of the header. 129-11: a phone
            shows the scene in a row above the list instead (see the
            `scene` prop of ZuckerList). */}
        {seasonalOn && !isMobile && (
          <SeasonScene season={season} always={alwaysOn(seasonNow)} />
        )}
        <StatusBar
          state={state.wsState}
          detail={state.wsDetail}
          user={state.user}
          me={state.me}
          onLogout={handleLogout}
          onSwitchServer={nativeShellBridge() ? () => void requestServerSwitch() : undefined}
          onOpenInvites={() => dispatch({ kind: "open_panel", panel: "invites" })}
        onOpenFriends={() => {
          dispatch({ kind: "open_panel", panel: "friends" });
          // 89-1: arriving on "add" when requests are waiting is what let two
          // of them sit unanswered behind the tab badge. Land on the tab that
          // holds the thing the badge is counting.
          if (state.pendingIncoming.length > 0) {
            dispatch({ kind: "friends_panel_tab_change", tab: "pending" });
          }
          handleFriendsRefresh();
        }}
          pendingFriendCount={state.pendingIncoming.length}
          // 112-5: your own picture, beside your name in the corner.
          avatars={state.avatars}
          selfHue={ownNickHue} // 115-8: the card over your own name
          attachmentController={attControllerRef.current ?? undefined}
          onOpenProfile={() => dispatch({ kind: "open_panel", panel: "profile" })}
          onOpenAdmin={() => {
            // 135-3: the entry keeps the depth of the entry below it, so
            // the phone stack does not count the admin page as a layer.
            // The admin flag lets onBackToChat find this entry.
            window.history.pushState(
              { chalkDepth: historyDepth(window.history.state), admin: true },
              "",
              "/admin",
            );
            dispatch({ kind: "route_to_admin" });
          }}
          updateAvailable={state.updateAvailable}
          onReload={() => window.location.reload()}
          onDismissUpdate={() => dispatch({ kind: "update_dismissed" })}
          serverRestarting={state.serverRestarting}
          presenceMode={state.myPresenceMode}
          effectivePresence={state.myEffectivePresence}
          onPresenceModeChange={(mode) =>
            dispatch({ kind: "presence_mode_set", mode })
          }
        />
        {desktopFrame && <FrameClaim active={!isMobile} />}
        {compactBar && <WindowControls maximized={desktopFrame?.maximized ?? false} />}
      </header>

      {/* 131-1: the call rail. Its own grid cell, left of the sidebar, for as
          long as you are in a call. Desktop only: the phone has its own
          call bar (PhoneCallBar.tsx) and call view (PhoneCallSheet.tsx).
          131-7: it carries the duration and every control. */}
      {railOn && state.user && (
        <CallRail
          activeChannelID={state.activeChannelID}
          stageOnScreen={activeChannel?.channelType === "voice" || showDMStage}
          onOpenMicSettings={() => setMicSettingsOpen(true)}
          onJumpToChannel={(id) => {
            jumpToCall(id);
            if (nativeCallView) setCallView(id); // 140-5a
          }}
          channels={state.channels}
          voiceRosters={state.voiceRosters}
          avatars={state.avatars}
          attachmentController={attControllerRef.current ?? null}
          selfUserID={state.user.id}
          selfDeviceID={state.user.device}
        />
      )}
      {!isMobile && (
        <aside class="chalk-sidebar" id="chalk-roster">
          <Sidebar
            // Phase 9.7f: nick colors in the roster context menu. hueForHandle
            // reports what a handle currently renders as (explicit pick, else
            // the automatic hash) so the picker opens on the live color;
            // onSetFriendHue persists a pick, or clears it back to automatic.
            // 47-5: it also tints the roster itself, so it honours the master
            // switch -- null means "leave this name the theme's color".
            nickColorsEnabled={selectChatPrefs(state.prefs).userColorsEnabled}
            hueForHandle={nickHueForHandle}
            selfHue={ownNickHue}
            onBlockUser={onBlockUser}
            onSetFriendHue={(handle, hue) => {
              // Same JSONB shallow-merge rule as the other chat prefs: ship the
              // whole chat object, not just the changed key.
              const c = clientRef.current;
              if (!c || !c.isOpen()) return;
              const current = selectChatPrefs(state.prefs);
              const key = handle.toLowerCase();
              const userHues = { ...current.userHues };
              if (hue === null) delete userHues[key];
              else userHues[key] = hue;
              c.send(TypePrefsSet, { patch: { chat: { ...current, userHues } } });
            }}
            channels={state.channelOrder.map((id) => state.channels[id])}
            friends={state.friends}
            groupingEnabled={selectRosterPrefs(state.prefs).groupingEnabled}
            // 134-1: chaos mode is desktop only.
            chaos={selectRosterPrefs(state.prefs).chaos && !isMobile}
            groupOverrides={selectRosterPrefs(state.prefs).groupOverrides}
            onSetChannelGroup={setChannelGroupPref}
            // 78-2: hiding a channel. The group override above and the hide
            // setting are per-user and synced in prefs. setChannelGroupPref
            // and setChannelHiddenPref (135-8, defined before the return)
            // rebuild them on every write, so entries for channels you have
            // left and watermarks that a message has passed do not pile up.
            // The phone row sheet calls the same functions.
            // 106-3: which name each row shows. 106-2: the owner's rename /
            // short-name edit, from the same context menu and from the phone row
            // sheet (135-8). The ack and the
            // channel_event push carry the result; nothing is applied
            // optimistically, so a refused rename leaves the row untouched.
            nameStyle={selectRosterPrefs(state.prefs).nameStyle}
            onUpdateChannel={updateChannelMeta}
            // 111-2/111-9: the banner. The menu picks a file or asks to edit;
            // the upload belongs here, where the channel crypto is -- the blob
            // is encrypted under the channel key exactly like a posted image.
            // What the menu never does is write: picking a file uploads it and
            // opens the editor, and only the editor's save sends anything. So
            // cancelling leaves an orphaned blob and nothing anyone can see.
            onPickChannelBanner={async (channelID, file) => {
              const up = await uploadBannerImage(channelID, file);
              const current = state.channels[channelID]?.banner ?? null;
              setBannerEditor({
                channelID,
                fresh: true,
                // A new picture inherits the framing the channel already
                // uses: someone who settled on a tall fitted band does not
                // want to set it again for every image.
                layout: { ...(current ?? DEFAULT_BANNER), attachmentID: up.id },
                localURL: up.url,
              });
            }}
            onEditChannelBanner={(channelID) => {
              const current = state.channels[channelID]?.banner;
              if (!current) return;
              setBannerEditor({ channelID, fresh: false, layout: current, localURL: null });
            }}
            onClearChannelBanner={(channelID) => {
              const c = clientRef.current;
              if (!c || !c.isOpen()) return;
              c.send<UpdateChannelPayload>(
                TypeUpdateChannel,
                { channel_id: channelID, banner: { attachment_id: "" } },
                "upch-" + Date.now(),
              );
            }}
            // 112-4: the roster draws whichever shared channel's copy is to
            // hand -- 112-9: and only when this reader asked for pictures
            // there. Withholding the map is the gate: no map, nothing drawn,
            // in the rows and in the roster's hover card alike.
            avatars={showRosterAvatarsPref ? state.avatars : undefined}
            friendColumns={friendColumnsPref}
            // 115-8: the hover card shows the framed picture whenever flair's
            // frames are on, whatever the roster-row switch says -- the card is
            // the one place a picture is worth looking at, and a frame nobody
            // can see is no frame.
            cardAvatars={showRosterAvatarsPref || (flair && flairFrames) ? state.avatars : undefined}
            attachmentController={attControllerRef.current ?? undefined}
            hiddenChannels={selectRosterPrefs(state.prefs).hidden}
            onSetChannelHidden={setChannelHiddenPref}
            // 114: what order the roster renders in. The reads are the
            // Sidebar's; every write goes through writeRosterOrder, which
            // prunes and size-checks before it sends and hands back a hint
            // when the order would not fit.
            channelSort={selectRosterPrefs(state.prefs).channelSort}
            groupSort={selectRosterPrefs(state.prefs).groupSort}
            channelOrder={selectRosterPrefs(state.prefs).channelOrder}
            groupOrder={selectRosterPrefs(state.prefs).groupOrder}
            activity={state.activity}
            hotChannels={hotChannels} // 115-2
            burstMinutes={flairBurstMinutes}
            waves={waves} // 115-3
            onSetGroupSort={(groupKey, mode) =>
              writeRosterOrder((order) => {
                const groupSort = { ...order.groupSort };
                // Back to the account default is the absence of an entry, not
                // a copy of it: change the default later and this group
                // follows, which is what "default" has to mean.
                if (mode === null) delete groupSort[groupKey];
                else groupSort[groupKey] = mode;
                return { ...order, groupSort };
              })
            }
            onSetChannelOrder={(groupKey, ids) =>
              writeRosterOrder((order) => {
                const channelOrder = { ...order.channelOrder };
                const groupSort = { ...order.groupSort };
                if (ids === null) {
                  // "reset order": the group forgets its list, its sort
                  // override and its place among the groups, all at once.
                  delete channelOrder[groupKey];
                  delete groupSort[groupKey];
                  return {
                    ...order,
                    channelOrder,
                    groupSort,
                    groupOrder: order.groupOrder.filter((k) => k !== groupKey),
                  };
                }
                // Saying where a channel goes IS choosing your own order, so
                // the group switches to manual with it.
                channelOrder[groupKey] = ids;
                groupSort[groupKey] = "manual";
                return { ...order, channelOrder, groupSort };
              })
            }
            onSetGroupOrder={(keys) =>
              writeRosterOrder((order) => ({ ...order, groupOrder: keys ?? [] }))
            }
            // 114-4: a drag across into another group. The group override and
            // the placement are one write because the roster object goes over
            // whole -- two writes in the same tick would race, and the second
            // would ship the pre-move overrides and undo the first.
            onMoveChannelToGroup={(channelID, group, groupKey, ids) =>
              writeRosterOrder((order) => {
                const groupOverrides = { ...order.groupOverrides };
                if (group === null) delete groupOverrides[channelID];
                else groupOverrides[channelID] = group;
                return {
                  ...order,
                  groupOverrides,
                  channelOrder: { ...order.channelOrder, [groupKey]: ids },
                  groupSort: { ...order.groupSort, [groupKey]: "manual" },
                };
              })
            }
            activeID={state.activeChannelID}
            ownUserID={state.user?.id ?? null}
            presence={state.presence}
            lastSeen={state.lastSeen}
            displayNames={displayNames}
            voiceRosters={state.voiceRosters}
            recInHeader={railChannelID !== null && !isMobile} // 131-10: header shows the live light
            liveBlinking={liveBlinkingFor} // 157-1
            unread={state.unread}
            onSelect={(id) => {
              dispatch({ kind: "set_active_channel", channelID: id });
              // 30-5c click-to-join (Addendum C, core): selecting a voice room
              // connects to it, Discord-style. The actual join call lives in
              // the keyStatus-driven effect above (it fires off this same
              // set_active_channel dispatch) so first-time visits -- where the
              // channel key isn't ready yet -- join automatically too, instead
              // of only on a later revisit.
            }}
            onFriendClick={(friendUserID) => {
              handleFriendClickInRoster(friendUserID);
            }}
            countdownNow={countdownNow}
            onCreateClick={() => {
              dispatch({ kind: "open_create_modal" });
            }}
            // 130-3: The + on the voice section. Set only if voice and guest rooms are on.
            onQuickRoomClick={
              state.voiceEnabled && (state.authConfig?.ephemeral_enabled ?? false)
                ? () => {
                    setQuickRoomOpen(true);
                  }
                : undefined
            }
            // 59-1: the friends "+" — the friends panel on its "add" tab,
            // where the server directory lists everyone addable.
            onAddFriendClick={() => {
              dispatch({ kind: "friends_panel_tab_change", tab: "add" });
              dispatch({ kind: "open_panel", panel: "friends" });
            }}
            // 53-1: the parking lot. Hidden when the setting says so; parking
            // itself is a state change, no server round-trip involved.
            parkingName={parking.hidden ? null : parking.name}
            parked={state.parked}
            onPark={park}
            // 49-6: the thread inbox lives with the other unread dots now.
            onOpenThreads={() => dispatch({ kind: "open_panel", panel: "threads" })}
            threadsUnread={threadsNeedingYou}
            // 87-4: the Reminders row, between the friends list and the parking lot.
            onOpenReminders={openReminders}
            remindersActive={remindersActive}
            remindersFired={remindersFired}
          />
          {/* 33-4: resize handle. The aside renders on desktop only (135-2),
              so the handle needs no check of its own. */}
          <SidebarResizer
            width={sidebarWidth}
            onPreview={setSidebarDrag}
            onCommit={commitSidebarWidth}
          />
        </aside>
      )}

      {/* 45-3: a voice channel's pane does not scroll. The call sits at the
          top and the scratchpad fills whatever is left above the composer.
          150-1: the scratchpad feed scrolls inside that space. See
          .chalk-main--voice. */}
      <main
        class={
          "chalk-main" +
          (state.parked
            ? " chalk-main--parked"
            : activeChannel?.channelType === "voice" && !isMobile
              ? " chalk-main--voice"
              : showDMStage
                ? " chalk-main--voice chalk-main--dmcall"
                : "")
        }
        /* 64-3/64-4: swipe right anywhere in the conversation does what the
           header's back button does. The left screen edge is unusable --
           iOS keeps it for its own history gesture -- so the gesture arms
           across the whole pane; the rules in swipe-back.ts are what keep
           an ordinary scroll from navigating. */
        onTouchStart={chatSwipe.onTouchStart}
        onTouchMove={chatSwipe.onTouchMove}
        onTouchEnd={chatSwipe.onTouchEnd}
        onTouchCancel={chatSwipe.onTouchCancel}
      >
        {/* 62-6: Zuckermode's list screen covers the conversation. The
            list stays mounted in chalk-phone-list and is hidden while a
            chat shows (135-3), so its filter, its open sections, and its
            scroll offset survive a visit to a chat. The chat branch below
            does not render on the list screen. The footer hides its
            composer the parked way. */}
        {zuckerActive && (
          <div class="chalk-phone-list" hidden={zuckerScreen !== "list"}>
            <ZuckerList
              dockTarget={zuckerScreen === "list" ? phoneDock : null}
              /* 129-11: the scene as a row above the list. It uses the same
                 gates as the header mount: the device switch and the server
                 switch. If a gate is off, nothing mounts. On a date in no
                 season, `season` is null and the neutral scenes show. The row has
                 no height between visits. The scene mounts only while the
                 list shows, so a hidden list never uses up a scene visit. */
              scene={
                seasonalOn && zuckerScreen === "list" ? (
                  <SeasonScene season={season} always={alwaysOn(seasonNow)} row />
                ) : null
              }
              rows={zuckerSplit.visible}
              hiddenRows={zuckerSplit.hidden}
              presence={state.presence}
              friends={zuckerFriends}
              voiceOccupants={zuckerVoiceOccupants}
              voiceLiveBlinking={anyLiveBlinking} // 157-1
              parkingName={parking.hidden ? null : parking.name}
              threadsUnread={threadsNeedingYou}
              onOpenReminders={openReminders} // 87-4
              remindersActive={remindersActive}
              remindersFired={remindersFired}
              hotChannels={hotChannels} // 115-2
              burstMinutes={flairBurstMinutes}
              waves={waves} // 115-3
              onSelect={(id) => {
                dispatch({ kind: "set_active_channel", channelID: id });
                // 64-8: re-entering the channel that is still active is a
                // reducer no-op, so the frozen unread window would predate
                // everything that accrued on the list screen. Re-freeze it so
                // the divider reflects what is actually unread now.
                dispatch({ kind: "unread_mark_refresh", channelID: id });
                // 135-5: a voice room opens its call view over the list. The
                // selection above loads the room key for the join button.
                if (state.channels[id]?.channelType === "voice") setCallView(id);
                else setZuckerScreen("chat");
              }}
              onFriendSelect={(userID) => {
                // An existing DM activates synchronously -- flip to it now. A
                // freshly created one flips via the dm_pending effect above
                // once the channel lands.
                const dmID = handleFriendClickInRoster(userID);
                if (dmID) {
                  // 64-8: same re-freeze as onSelect, same no-op reason.
                  dispatch({ kind: "unread_mark_refresh", channelID: dmID });
                  setZuckerScreen("chat");
                }
              }}
              onPark={park}
              onOpenThreads={() => dispatch({ kind: "open_panel", panel: "threads" })}
              onAddFriend={() => {
                dispatch({ kind: "friends_panel_tab_change", tab: "add" });
                dispatch({ kind: "open_panel", panel: "friends" });
              }}
              onCreateChannel={() => dispatch({ kind: "open_create_modal" })}
              countdownNow={countdownNow}
              shown={zuckerScreen === "list"}
              onRowMenu={(id) => setRowMenu(id)}
            />
          </div>
        )}
        {zuckerActive && zuckerScreen === "list" ? null :
        /* 53-1: the parking lot wins over whatever channel is still
            selected. Nothing about that channel is unloaded -- messages, the
            call, the key state all stay exactly as they were; they are just
            not on screen. The composer is hidden the same way (see the
            footer), which keeps a half-typed line out of sight without
            losing it. */
        state.parked ? (
          <>
            <div class="chalk-channel-header" data-testid="channel-header">
              {zuckerActive && (
                <button
                  type="button"
                  class="chalk-zucker-back"
                  aria-label="back to conversations"
                  data-testid="zucker-back"
                  onClick={() => {
                    // Un-park on the way out: the list is the home screen
                    // here, so "parked" would otherwise linger invisibly.
                    dispatch({ kind: "set_parked", parked: false });
                    setZuckerScreen("list");
                  }}
                >
                  ‹
                </button>
              )}
              <span class="chalk-channel-header-name">{parking.name}</span>
            </div>
            <div
              class="chalk-parking"
              data-testid="parking-lot"
              role="img"
              aria-label={`${parking.name} — the conversation is hidden`}
            >
              <Logo class="chalk-parking-mark" />
            </div>
          </>
        ) : activeChannel ? (
          <>
            {/* 111-3: the header block -- the title row and, under it, the
                channel's pinned image. The wrapper is what sticks now, so
                the band stays with the title instead of scrolling out from
                under it; with no banner it renders exactly as before. */}
            <div class="chalk-channel-headwrap">
              <div class="chalk-channel-header" data-testid="channel-header">
                {/* 62-6: Zuckermode's way back to the list. Sits in the sticky
                    header, so it is reachable however deep the scrollback. */}
                {zuckerActive && (
                  <button
                    type="button"
                    class="chalk-zucker-back"
                    aria-label="back to conversations"
                    data-testid="zucker-back"
                    onClick={() => setZuckerScreen("list")}
                  >
                    ‹
                  </button>
                )}
                {/* 147-1: the global header is hidden in a conversation on the
                    phone, so the chat bar shows the connection state there.
                    The dot shows only while the WebSocket is not open. */}
                {zuckerActive && state.wsState !== "open" && (
                  <span
                    class={`chalk-status-dot chalk-status-dot--${state.wsState} chalk-channel-header-conn`}
                    role="img"
                    aria-label={CONNECTION_LABELS[state.wsState]}
                    title={CONNECTION_LABELS[state.wsState]}
                    data-testid="channel-header-conn"
                  />
                )}
                {/* 30-5: channel-kind glyph -- text vs voice, matching the
                    sidebar. DMs keep their textual tag instead. */}
                {!activeChannel.isDM && (
                  <span
                    class={`chalk-chglyph chalk-chglyph--header ${activeChannel.channelType === "voice" ? "chalk-chglyph--voice" : "chalk-chglyph--text"}`}
                  >
                    <ChannelGlyph
                      type={activeChannel.channelType === "voice" ? "voice" : "text"}
                    />
                  </span>
                )}
                <span class="chalk-channel-header-name">
                  {displayName(activeChannel, state.user?.id ?? null)}
                </span>
                {/* 115-2: the room you are in can be burning too. */}
                {hotChannels.has(activeChannel.id) && (
                  <Flame channelID={activeChannel.id} minutes={flairBurstMinutes} where="header" />
                )}
                {activeChannel.isDM && <span class="chalk-channel-header-tag">dm</span>}
                {!activeChannel.isDM && (
                  <ModeBadge
                    mode={activeChannel.governanceMode}
                    onClick={() => dispatch({ kind: "open_panel", panel: "governance" })}
                  />
                )}
                <EncryptionIndicator
                  status={
                    state.activeChannelID ? keyStatus[state.activeChannelID] : undefined
                  }
                  onClick={() => {
                    // 148-4: Open the panel with the picker closed.
                    setMembersAddNonce(0);
                    dispatch({ kind: "open_panel", panel: "members" });
                  }}
                />
                {/* 148-4: Add a member from the header. It does not show in a DM.
                    It does not show in a democratic channel, where an add needs
                    a vote and the server refuses a unilateral add. */}
                {!activeChannel.isDM && activeChannel.governanceMode !== "democratic" && (
                  <button
                    type="button"
                    class="chalk-channel-add"
                    onClick={() => {
                      setMembersAddNonce((n) => n + 1);
                      dispatch({ kind: "open_panel", panel: "members" });
                    }}
                    title="add one of your friends to this channel"
                    aria-label="add member"
                    data-testid="channel-add-member"
                  >
                    <AddFriendIcon size={14} fine={false} />
                  </button>
                )}
                {/* 130-4: Guest links one click away for the creator of the room.
                    The members panel keeps its row as the second path.
                    148-4: The button is a link icon, like the crown and the
                    lock. The aria-label names it. */}
                {isTemporaryRoomOwner && (
                  <button
                    type="button"
                    class="chalk-channel-guests"
                    onClick={() => setGuestInvitesOpen(true)}
                    title="mint a link that lets someone without an account join this room"
                    aria-label="invite guests"
                    data-testid="channel-guest-invites"
                  >
                    <GuestLinkIcon />
                  </button>
                )}
                {/* 148-4: End room now for the owner, after the guest link icon.
                    It opens the same confirmation as the members panel button.
                    The aria-label names it. */}
                {isTemporaryRoomOwner && (
                  <button
                    type="button"
                    class="chalk-channel-end"
                    onClick={openEndRoom}
                    title="end this room now and delete it for everyone"
                    aria-label="end room now"
                    data-testid="channel-end-room"
                  >
                    <EndRoomIcon />
                  </button>
                )}
                {/* 149-3: the DM call button. When this user is in the call, it
                    opens the call view on the phone. Otherwise it starts the call,
                    or joins it if the friend is already in. It is disabled while
                    the ring rings.
                    149-5: On desktop, in the call, it switches between the call
                    view and the chat. It shows the speech bubble while the call
                    view shows, and the handset while the chat shows. The button
                    has aria-pressed while this user is in the call. */}
                {activeChannel.isDM && state.voiceEnabled && (
                  <button
                    type="button"
                    class="chalk-channel-call"
                    onClick={() => {
                      if (railChannelID === activeChannel.id) {
                        if (zuckerActive) setCallView(activeChannel.id);
                        else setDMStage(showDMStage ? null : activeChannel.id);
                        return;
                      }
                      void startDMCall();
                    }}
                    disabled={outgoingRing?.phase === "ringing"}
                    title={dmCallLabel}
                    aria-label={dmCallLabel}
                    aria-pressed={railChannelID === activeChannel.id && !isMobile ? showDMStage : undefined}
                    data-testid="channel-call"
                  >
                    {showDMStage ? <ChatsIcon size={14} fine={false} /> : <CallIcon />}
                  </button>
                )}
                {/* 135-5: on the phone a voice room's page is its chat. This
                    button opens the call view. */}
                {isMobile && activeChannel.channelType === "voice" && state.voiceEnabled && (
                  <button
                    type="button"
                    class="chalk-channel-search"
                    onClick={() => setCallView(activeChannel.id)}
                    aria-label="open the call"
                    data-testid="phone-open-call"
                  >
                    call
                  </button>
                )}
                {/* 160-1: the mic status of the call. It shows on the desktop, in the header of the room that holds the call. */}
                {!isMobile && railChannelID === activeChannel.id && (
                  <VoiceMicStatus onOpenSettings={() => setMicSettingsOpen(true)} />
                )}
                {/* 61-2: message search. Also on Ctrl/Cmd+K. 137-5: the phone
                    shows an icon, so this button has the same square size as
                    the other buttons of the header. */}
                <button
                  type="button"
                  class="chalk-channel-search"
                  onClick={() => dispatch({ kind: "open_panel", panel: "search" })}
                  title="search messages (Ctrl+K)"
                  aria-label="search messages"
                  data-testid="channel-search-button"
                >
                  {isMobile ? <SearchIcon /> : "search"}
                </button>
              </div>
              {/* Renders nothing without a banner, without the channel key,
                  or with the appearance pref off -- and when the pref is off
                  the component never mounts, so it costs no fetch and no
                  decrypt rather than being hidden. */}
              {showChannelBanner && activeChannel.banner && attControllerRef.current && (
                <ChannelBanner
                  channelID={activeChannel.id}
                  layout={activeChannel.banner}
                  controller={attControllerRef.current}
                />
              )}
            </div>
            {/* Phase 30 (30-4): the minimal call surface for voice channels.
                The panel renders on desktop only. On the phone a voice room's
                page is its chat, and the call view opens from the "call"
                button in the header. Key by channel id so switching rooms
                mounts a new panel. Only a leave ends a call. */}
            {activeChannel.channelType === "voice" && !state.voiceEnabled && (
              <div class="chalk-voice-panel chalk-voice-disabled" data-testid="voice-disabled">
                voice is disabled on this server (CHALK_VOICE_ENABLED)
              </div>
            )}
            {/* 149-3: the status strip of the ring that this user started in
                this DM. The cancel button shows while the ring rings. */}
            {outgoingRing && outgoingRing.channelID === activeChannel.id && (
              <div
                class={"chalk-dmcall-strip" + (outgoingRing.phase === "ended" ? " chalk-dmcall-strip--ended" : "")}
                role="status"
                data-testid="dm-call-status"
              >
                <span>{ringStatusLine(outgoingRing, displayName(activeChannel, state.user?.id ?? null))}</span>
                {outgoingRing.phase === "ringing" && (
                  <button
                    type="button"
                    class="chalk-button"
                    onClick={cancelDMCall}
                    data-testid="dm-call-cancel"
                  >
                    cancel
                  </button>
                )}
              </div>
            )}
            {/* 149-3: the call panel also shows for a DM while this user is in
                its call.
                149-5: It mounts only while the call view shows. The chat stays
                mounted and the CSS hides it, so the scroll place stays. */}
            {(activeChannel.channelType === "voice" || showDMStage) &&
              state.voiceEnabled && state.user && ccReady && !isMobile && (
              <VoiceCallPanel
                key={activeChannel.id}
                channel={activeChannel}
                selfUserID={state.user.id}
                selfDeviceID={state.user.device}
                client={clientRef}
                cc={ccRef}
                roster={state.voiceRosters[activeChannel.id] ?? []}
                keyReady={keyStatus[activeChannel.id] === "ready"}
                showLatency={!!voicePrefs.showLatency}
                popoutsOnTop={!!voicePrefs.popoutsOnTop} // 118-1
                selfPersona={state.me?.persona ?? ""} // 152-2
              />
            )}
            <MessageList
              messages={activeMessages}
              ephemeral={activeChannel.channelType === "voice"}
              // 55-1: scroll-up pagination.
              onLoadOlder={onLoadOlder}
              historyComplete={!!state.historyComplete[activeChannel.id]}
              oldestSeq={oldestLoadedSeq}
              // 143-2: the place of the reader.
              place={place}
              onPlaceDone={onPlaceDone}
              onPlace={(spot) => {
                const { shown, userID } = placeCtxRef.current;
                if (!shown || userID === "") return;
                savePlace({ ...spot, userID, channelID: activeChannel.id, at: Date.now() });
              }}
              // 33-4: channelID drives the "land on entry" scroll; the mark
              // is the frozen unread window the divider is drawn from.
              channelID={activeChannel.id}
              unreadMark={state.unreadMarks[activeChannel.id]}
              // 49-1: "show message" jump target from the thread panel.
              flashMessageID={
                flashMessage && flashMessage.channelID === activeChannel.id
                  ? flashMessage.messageID
                  : null
              }
              onFlashDone={() => setFlashMessage(null)}
              // 112-3: the channel's pictures. The slot exists only when
              // somebody in the room has one, so a channel where nobody has
              // looks exactly as it did before 112.
              avatarFor={(userID) => state.avatars[activeChannel.id]?.[userID] ?? null}
              // 112-8: off unless this reader asked for them, and then only
              // when somebody in the channel actually has one.
              showAvatars={
                showAvatarsPref && Object.keys(state.avatars[activeChannel.id] ?? {}).length > 0
              }
              ownDevice={state.user?.device ?? null}
              ownUserID={state.user?.id ?? null}
              ownHandle={state.me?.username ?? null}
              members={activeChannel.members ?? []}
              // 92-6: what the sender hover card draws beyond the handle.
              presence={state.presence}
              lastSeen={state.lastSeen}
              displayNames={displayNames}
              isDM={activeChannel.isDM}
              display={selectChatPrefs(state.prefs)}
              giphyPref={selectGiphyPref(state.prefs)}
              onRequestEnableGiphy={() => setGiphyConsentOpen(true)}
              linkPreviewHide={state.prefs?.linkpreviewHideCards === true}
              threadSeen={state.threadSeen}
              canDeleteMessage={(m) => deleteActionOf(m) !== "none"}
              onDeleteMessage={onDeleteMessage}
              deleteLabelFor={(m) => deleteLabelFor(deleteActionOf(m))}
              canEditMessage={canEditMessageOf}
              onEditMessage={(m) => setEditingFeed({ id: m.id, body: m.body })}
              editingMessageID={editingFeed?.id ?? null}
              reactions={state.reactions}
              onToggleReaction={(m, emoji) => void toggleReaction(m, emoji)}
              onPickReaction={(m) => setReactionPickerFor(m)}
              attachmentController={attControllerRef.current ?? undefined}
              onOpenThread={(parentID, threadID) => {
                // Phase 10b: store the open thread on AppState. 10c
                // will render a panel keyed off this. For now, the
                // dispatch + console.log lets you verify the click
                // path works.
                if (!state.activeChannelID) return;
                console.log("[chalk] open_thread", {
                  channelID: state.activeChannelID,
                  threadID,
                  parentID,
                });
                dispatch({
                  kind: "open_thread",
                  channelID: state.activeChannelID,
                  threadID,
                });
              }}
              onQuoteMessage={onQuoteFeed}
              // 87-3: not in a voice channel, because its scratchpad messages
              // are deleted when the call ends. The thread panel passes
              // neither prop.
              onRemindMessage={activeChannel.channelType === "voice" ? undefined : onRemindMessage}
              // 162-2: also in a voice channel. A report is a record of the
              // operator, and it stays after the call and its scratchpad end.
              onReportMessage={onReportMessage}
              onBlockSender={onBlockUser}
              blockedUserIDs={blockedUserIDs}
              pendingReminders={pendingReminders}
              empty={!state.historyLoaded[activeChannel.id]
                ? "loading history..."
                : activeChannel.channelType === "voice"
                  ? "notes for this call. it is all deleted for everyone when the last person leaves."
                  : activeChannel.isDM
                    ? `be the first to write to ${displayName(activeChannel, state.user?.id ?? null)}.`
                    : `be the first to write something in ${displayName(activeChannel, state.user?.id ?? null)}.`}
              emptyTitle={!state.historyLoaded[activeChannel.id]
                ? undefined
                : activeChannel.channelType === "voice"
                  ? "scratchpad"
                  : "no messages yet"}
            />
          </>
        ) : (
          <div class="chalk-main-empty" data-testid="no-channel">
            {/* 133-6: the same stack as the empty feed, without a channel. */}
            <div class="chalk-empty">
              <Logo class="chalk-empty-mark" tone="theme" />
              <p class="chalk-empty-title">
                {state.channelOrder.length === 0 ? "no channels yet" : "no channel open"}
              </p>
              <p class="chalk-empty-hint">
                {state.channelOrder.length === 0
                  ? "create one with the + beside channels to get started."
                  : "select a channel from the sidebar."}
              </p>
            </div>
          </div>
        )}
      </main>

      {state.openThread && activeChannel && (() => {
        // Phase 10c: resolve the panel's inputs.
        // - parent: thread head from the channel cache (filtered out of
        //   activeMessages but present in allActiveMessages).
        // - replies: from threadMessages keyed by threadID.
        const tid = state.openThread.threadID;
        const parent = allActiveMessages.find((m) => m.id === tid);
        const replies = state.threadMessages[tid] ?? [];
        const loaded = state.threadLoaded[tid] ?? false;
        // 49-1: title + "show message". The inbox row stands in when the
        // parent is not in the channel cache: it carries the decrypted head
        // preview and the head's seq (which the jump's backfill needs).
        const inboxRow = [...state.threadInboxAgedUnread, ...state.threadInboxActive].find(
          (r) => r.threadID === tid,
        );
        // 49-2: a head with no text titles by its attachments -- "[image]"
        // straight off the refs (only image kinds carry an inline preview),
        // upgraded to "image: cat.png" once the meta effect above resolves.
        const headRefs = parent?.attachments ?? [];
        const title = parent?.deleted
          ? null
          : threadTitle(parent?.body ?? inboxRow?.headBody) ??
            attachmentTitle(
              headRefs.length,
              headRefs.every((r) => !!r.encPreviewB64),
              headRefs.length === 1 && headMetaName?.refID === headRefs[0]!.id
                ? headMetaName.name
                : undefined,
            );
        const threadChannelID = state.openThread.channelID;
        return (
          <ThreadPanel
            parent={parent}
            title={title}
            onShowParent={() => {
              setFlashMessage({
                channelID: threadChannelID,
                messageID: tid,
                seq: parent?.seq ?? inboxRow?.headSeq ?? null,
              });
              // On mobile the panel covers the feed entirely, so the jump
              // would be invisible behind it.
              if (isMobile) dispatch({ kind: "close_thread" });
            }}
            replies={replies}
            loaded={loaded}
            ownDevice={state.user?.device ?? null}
            ownUserID={state.user?.id ?? null}
            ownHandle={state.me?.username ?? null}
            members={activeChannel.members ?? []}
            presence={state.presence}
            lastSeen={state.lastSeen}
            displayNames={displayNames}
            isDM={activeChannel.isDM}
            display={selectChatPrefs(state.prefs)}
            disabled={state.wsState !== "open"}
            canDeleteMessage={(m) => deleteActionOf(m) !== "none"}
            onDeleteMessage={onDeleteMessage}
            deleteLabelFor={(m) => deleteLabelFor(deleteActionOf(m))}
            canEditMessage={canEditMessageOf}
            onEditMessage={(m) => setEditingThread({ id: m.id, body: m.body })}
            reactions={state.reactions}
            onToggleReaction={(m, emoji) => void toggleReaction(m, emoji)}
            onPickReaction={(m) => setReactionPickerFor(m)}
            editing={editingThread}
            quote={quoteThread}
            onQuoteMessage={onQuoteThread}
            // 162-2: reporting, as in the feed.
            onReportMessage={onReportMessage}
            onBlockSender={onBlockUser}
            blockedUserIDs={blockedUserIDs}
            onEditSubmit={async (body) => {
              const ok = await submitEdit(editingThread, body);
              if (ok) setEditingThread(null);
              return ok;
            }}
            onEditCancel={() => setEditingThread(null)}
            onEditLast={() => {
              const list = state.threadMessages[tid] ?? [];
              const m = lastEditableMessage(list, state.user?.id ?? null, Date.now());
              if (m) setEditingThread({ id: m.id, body: m.body });
            }}
            onClose={() => dispatch({ kind: "close_thread" })}
            onSend={(body, pending, opts) => onSend(body, tid, pending, opts)}
            enableAttachments
            giphyEnabled={state.authConfig?.giphy_enabled ?? false}
            giphyReady={selectGiphyPref(state.prefs) === "enabled"}
            onRequestEnableGiphy={() => setGiphyConsentOpen(true)}
            linkPreviewEnabled={state.authConfig?.linkpreview_enabled ?? false}
            linkPreviewPref={selectLinkPreviewPref(state.prefs)}
            linkPreviewDomains={linkPreviewDomains}
            onRequestEnableLinkPreview={() => setLinkPreviewConsentOpen(true)}
            toolStyle={selectChatPrefs(state.prefs).composerToolStyle}
            attachmentController={attControllerRef.current ?? undefined}
            giphyPref={selectGiphyPref(state.prefs)}
            linkPreviewHide={state.prefs?.linkpreviewHideCards === true}
            focusKey={isMobile ? null : tid}
          />
        );
      })()}

      {/* 91-1: the height rides on the footer rather than the shell so only
          this composer inherits it -- the thread panel's field is its own
          size. Omitted on mobile, where the footer stacks and the divider
          carries no handle. */}
      <footer
        class="chalk-footer"
        style={
          !isMobile && composerHeight > 0 ? `--chalk-composer-h:${composerHeight}px` : undefined
        }
      >
        {/* 147-2: the slot renders on every phone screen, not only on the list. The
            list restores its scroll offset in the same commit as the bar. If the
            slot came back later, the list was 48px taller at that moment, and the
            offset was clamped. In a chat the slot is empty. */}
        {zuckerActive && <div class="chalk-footer-dock" ref={setPhoneDock} />}
        {!isMobile && (
          <ComposerResizer
            height={composerHeight}
            onPreview={setComposerDrag}
            onCommit={commitComposerHeight}
          />
        )}
        {/* 53-1: hidden, not unmounted -- the composer owns its draft and its
            pending attachments in local state, and parking must not be a way
            to lose the message you were halfway through writing. The voice
            controls beside it stay: they carry no text.
            149-5: The call view of a DM parks it the same way, so a draft
            survives. */}
        {/* 43-11: the typing line sits on the top border of the footer (see
            .chalk-typing), so it takes no footer height. It is a child of
            the footer and not of footer-main. A transform on footer-main
            during a swipe and during the chat-in animation would move the
            anchor of the line. The line hides when the composer is parked. */}
        {!(state.parked || (zuckerActive && zuckerScreen === "list") || showDMStage) && (
          <TypingLine
            channelID={state.activeChannelID}
            members={activeChannel?.members}
            isDM={!!activeChannel?.isDM}
            display={selectChatPrefs(state.prefs)}
          />
        )}
        <div
          class={`chalk-footer-main ${state.parked || (zuckerActive && zuckerScreen === "list") || showDMStage ? "chalk-footer-main--parked" : ""}`}
          data-testid="footer-main"
        >
          {state.activeChannelID && (
            <JoinNotice
              joins={state.recentJoins[state.activeChannelID] ?? []}
              onDismiss={() =>
                dispatch({ kind: "joins_dismissed", channelID: state.activeChannelID! })
              }
            />
          )}
          {state.activeChannelID && (state.rosterNotices[state.activeChannelID]?.length ?? 0) > 0 && (
            <RosterNoticeBar
              notices={state.rosterNotices[state.activeChannelID]!}
              onDismiss={() => void dismissRosterNotices(state.activeChannelID!)}
            />
          )}
          {state.activeChannelID && dmRefused[state.activeChannelID] && (
            <div class="chalk-join-notice" role="status" data-testid="dm-blocked-notice">
              <span class="chalk-join-notice-text">
                Your message was not sent. The other person in this conversation has blocked you.
              </span>
              <button
                type="button"
                class="chalk-join-notice-dismiss"
                onClick={() =>
                  setDmRefused((prev) => {
                    const next = { ...prev };
                    delete next[state.activeChannelID!];
                    return next;
                  })
                }
                aria-label="dismiss"
                title="dismiss"
              >
                ✕
              </button>
            </div>
          )}
          <Composer
            toolStyle={selectChatPrefs(state.prefs).composerToolStyle}
            emoticons={selectChatPrefs(state.prefs).emoticons}
            disabledReason={
              state.wsState !== "open"
                ? "offline"
                : !state.activeChannelID
                ? "no_channel"
                : keyStatus[state.activeChannelID] === "ready"
                ? null
                : keyStatus[state.activeChannelID] === "waiting"
                ? "waiting_for_key"
                : "encryption_initializing"
            }
            onSend={(body, pending, opts) => onSend(body, undefined, pending, opts)}
            onTyping={notifyTyping}
            editing={editingFeed}
            quote={quoteFeed}
            onEditSubmit={async (body) => {
              const ok = await submitEdit(editingFeed, body);
              if (ok) setEditingFeed(null);
              return ok;
            }}
            onEditCancel={() => setEditingFeed(null)}
            onEditLast={() => {
              const cid = state.activeChannelID;
              if (!cid) return;
              // Feed-only: thread replies belong to the thread composer's
              // cursor-up, not this one.
              const list = (state.messages[cid] ?? []).filter((m) => !m.parentID);
              const m = lastEditableMessage(list, state.user?.id ?? null, Date.now());
              if (m) setEditingFeed({ id: m.id, body: m.body });
            }}
            // While a thread is open its composer owns the caret; closing the
            // thread hands it back here.
            focusKey={isMobile || state.openThread ? null : state.activeChannelID}
            enableAttachments
            giphyEnabled={state.authConfig?.giphy_enabled ?? false}
            giphyReady={selectGiphyPref(state.prefs) === "enabled"}
            onRequestEnableGiphy={() => setGiphyConsentOpen(true)}
            linkPreviewEnabled={state.authConfig?.linkpreview_enabled ?? false}
            linkPreviewPref={selectLinkPreviewPref(state.prefs)}
            linkPreviewDomains={linkPreviewDomains}
            onRequestEnableLinkPreview={() => setLinkPreviewConsentOpen(true)}
            // 56-1: @ completes against the channel roster. DMs included --
            // a mention there is odd but harmless, and 33-3 highlights it.
            mentionHandles={activeChannel?.members.map((m) => m.handle)}
          />
        </div>
        {/* 135-5: the phone's call bar. The footer stacks in column-reverse,
            so the last child is the top of the stack: above the composer. */}
        {zuckerActive && callView === null && state.user && (
          <PhoneCallBar
            room={railChannelID ? state.channels[railChannelID] : undefined}
            selfUserID={state.user.id}
            onOpen={(id) => setCallView(id)}
          />
        )}
      </footer>

      {/* 135-8: the sheet of a phone list row. */}
      {zuckerActive && rowMenu !== null && state.channels[rowMenu] && (() => {
        const ch = state.channels[rowMenu];
        const roster = selectRosterPrefs(state.prefs);
        const hiddenNow = zuckerSplit.hidden.some((r) => r.id === rowMenu);
        const row = [...zuckerSplit.visible, ...zuckerSplit.hidden].find((r) => r.id === rowMenu);
        return (
          <PhoneRowSheet
            key={rowMenu}
            channel={ch}
            title={row?.name ?? ch.name}
            ownUserID={state.user?.id ?? null}
            hidden={hiddenNow ? roster.hidden[rowMenu] : undefined}
            overrides={roster.groupOverrides}
            groupNames={knownGroups(
              state.channelOrder.map((id) => state.channels[id]).filter((c) => c && c.channelType !== "voice"),
              roster.groupOverrides,
            )}
            onSetHidden={(mode) => setChannelHiddenPref(rowMenu, mode)}
            onSetGroup={(group) => setChannelGroupPref(rowMenu, group)}
            onUpdate={(patch) => updateChannelMeta(rowMenu, patch)}
            onClose={() => setRowMenu(null)}
          />
        );
      })()}

      {/* 135-5: the phone's call view, over the screen under it. */}
      {(zuckerActive || nativeCallView) && callView !== null && state.user && (() => {
        const CallView = nativeCallView ? NativeCallView : PhoneCallSheet;
        const room = state.channels[callView];
        return (
        <CallView
          key={callView}
          roomID={callView}
          room={room}
          roster={state.voiceRosters[callView] ?? []}
          avatars={state.avatars[callView] ?? {}}
          attachmentController={attControllerRef.current ?? null}
          selfUserID={state.user.id}
          selfDeviceID={state.user.device}
          keyReady={ccReady && keyStatus[callView] === "ready"}
          chatUnread={(() => {
            const u = state.unread[callView];
            return !!u && u.lastSeq > u.lastReadSeq;
          })()}
          onJoin={() => {
            const ch = state.channels[callView];
            if (!ch || !state.user) return;
            void voiceSession.join({
              channelID: ch.id,
              channelName: ch.name,
              selfUserID: state.user.id,
              selfDeviceID: state.user.device,
              client: clientRef,
              cc: ccRef,
            });
          }}
          onClose={() => setCallView(null)}
          onOpenChat={() => {
            dispatch({ kind: "set_active_channel", channelID: callView });
            dispatch({ kind: "unread_mark_refresh", channelID: callView });
            if (zuckerActive) setZuckerScreen("chat");
            setCallView(null);
          }}
          onOpenSettings={() => setMicSettingsOpen(true)}
        />
        );
      })()}


      {state.createModalOpen && (
        <CreateChannelModal
          friends={state.friends}
          loading={!state.friendsLoaded}
          voiceEnabled={state.voiceEnabled}
          ephemeralEnabled={state.authConfig?.ephemeral_enabled ?? false}
          knownGroups={knownGroups(
            Object.values(state.channels),
            selectRosterPrefs(state.prefs).groupOverrides
          )}
          onClose={() => dispatch({ kind: "close_create_modal" })}
          onSubmit={onCreateChannel}
        />
      )}

      {/* 130-3: The user types a name only. The lifetime is fixed and no member is picked. */}
      {quickRoomOpen && (
        <QuickRoomModal
          ttlSecs={QUICK_ROOM_TTL_SECS}
          onClose={() => {
            quickRoomPendingRef.current = false;
            setQuickRoomOpen(false);
          }}
          onSubmit={(name) => {
            quickRoomPendingRef.current = true;
            onCreateChannel(name, false, [], true, DEFAULT_GROUP, QUICK_ROOM_TTL_SECS, "");
          }}
        />
      )}

      {incomingRing && state.channels[incomingRing.channelID] && (
        <IncomingCallCard
          callerName={displayName(state.channels[incomingRing.channelID], state.user?.id ?? null)}
          onAccept={() => void acceptIncoming().catch(() => {})}
          onDecline={declineIncoming}
        />
      )}
      {/* Phase 26 (governance prereq) / 35-4: delete confirmation. The copy
          and the number of confirms follow the staged message's action --
          retracting your own message is not the same act as an owner erasing
          someone else's, and in a democratic channel this only opens a vote. */}
      <ConfirmModal
        open={pendingDelete !== null}
        title={
          deleteAction === "proposal"
            ? "Propose deleting this message?"
            : deleteAction === "own"
              ? "Delete your message?"
              : deleteStep === 1
                ? "Delete this message?"
                : "Delete for everyone — are you sure?"
        }
        body={
          deleteAction === "proposal"
            ? "This channel is in democratic mode, so nobody deletes another member's message alone. This opens a proposal the channel votes on; the message stays until a majority agrees."
            : deleteAction === "own"
              ? "This removes your message from the server for everyone in the channel. Anyone who already read it may still have a local copy."
              : deleteStep === 1
                ? "As the channel owner you can delete this for everyone, including its author. This cannot be undone."
                : "Last check: the message is erased from the server for every member. Anyone who already read it may still have a local copy."
        }
        confirmLabel={
          deleteAction === "proposal"
            ? "Start vote"
            : deleteAction === "own"
              ? "Delete"
              : deleteStep === 1
                ? "Continue"
                : "Yes, delete for everyone"
        }
        danger={deleteAction !== "proposal"}
        busy={deleteBusy}
        onConfirm={confirmDeleteMessage}
        onCancel={() => {
          setPendingDelete(null);
          setDeleteStep(1);
        }}
      />

      {/* 87-3: the reminder modal. Opens from the row menu. */}
      <ReminderModal
        open={remindTarget !== null}
        error={remindError}
        currentDueAt={remindCurrent?.dueAt ?? null}
        onPick={onSetReminder}
        onRemove={onRemoveReminder}
        onCancel={closeRemind}
      />

      {/* 162-2: the report dialog. Opens from the row menu. */}
      <ReportModal target={reportTarget} onClose={closeReport} />

      <ConfirmModal
        open={blockTarget !== null}
        title={`block ${blockTarget?.label ?? ""}?`}
        body={
          <>
            <p>
              They can no longer send you friend requests, call you, start a direct message with
              you, or send in a direct message you already have. Their messages in channels you
              share are collapsed for you, and you get no sounds or notifications for them. If
              you are friends, the friendship ends.
            </p>
            <p>
              chalk does not tell them, but they notice when a direct message or a friend request
              fails. You can unblock them in friends, under blocked.
            </p>
          </>
        }
        confirmLabel="block"
        danger
        onConfirm={() => {
          if (blockTarget) handleFriendBlock(blockTarget.userID);
          setBlockTarget(null);
        }}
        onCancel={() => setBlockTarget(null)}
      />

      {/* 87-4: the reminders panel. It mounts only while open, so its clock and
          its snooze state start new at each open. */}
      {state.openPanel === "reminders" && (
        <RemindersPanel
          rows={reminderRows}
          channelNames={panelChannelNames}
          onJump={onJumpReminder}
          onSnooze={onSnoozeReminder}
          onDone={onDoneReminder}
          onClose={() => dispatch({ kind: "close_panel" })}
        />
      )}

      {/* att-4b: Giphy consent. Reuses ConfirmModal -- confirm enables Giphy
          (the viewer accepts that rendering a GIF fetches it from Giphy's CDN,
          revealing their IP to Giphy); cancel leaves the pref unchanged. The
          explicit "disable" path is just unchecking the settings toggle. */}
      <ConfirmModal
        open={giphyConsentOpen}
        title="Enable Giphy?"
        body={
          "Giphy GIFs are loaded directly from Giphy's servers. Turning this on means your browser will fetch GIFs from Giphy's CDN when a Giphy message is shown, which reveals your IP address and which GIF you're viewing to Giphy. Messages stay end-to-end encrypted; only the GIF render reaches out. This choice is per-device and only affects you -- other members are never made to fetch anything. You can turn it off anytime in settings."
        }
        confirmLabel="Enable Giphy"
        onConfirm={() => {
          sendGiphyPref("enabled");
          setGiphyConsentOpen(false);
        }}
        onCancel={() => setGiphyConsentOpen(false)}
      />

      {/* 57-3: link-preview consent. Confirm enables SENDER-side preview
          generation -- the only network cost is the user's own chalkd
          fetching a page they were about to link. Recipients never fetch
          anything; the preview rides inside the encrypted message. */}
      <ConfirmModal
        open={linkPreviewConsentOpen}
        title="Enable link previews?"
        body={
          "When you paste a link from a whitelisted site (YouTube, Steam by default), chalk asks YOUR server to fetch the page and bundles a small preview -- title, description, thumbnail -- into the encrypted message. The linked site sees your server's address, not yours; your server sees which link you previewed. Other members never fetch anything -- the preview travels end-to-end encrypted like the rest of the message. Every preview is shown to you first and can be removed before sending. You can turn this off anytime in settings."
        }
        confirmLabel="Enable previews"
        onConfirm={() => {
          sendLinkPreviewPref("enabled");
          setLinkPreviewConsentOpen(false);
        }}
        onCancel={() => setLinkPreviewConsentOpen(false)}
      />

      {/* 37-5: pick a NEW reaction for a message. Existing chips toggle
          directly; this is only for adding one that isn't on the row yet.
          Reuses the composer's emoji picker unchanged. Closes on pick --
          unlike the composer, where several emoji in a row is normal. */}
      <EmojiPicker
        open={reactionPickerFor !== null}
        onClose={() => setReactionPickerFor(null)}
        onPick={(char) => {
          const m = reactionPickerFor;
          setReactionPickerFor(null);
          if (m) void toggleReaction(m, char);
        }}
      />

      {state.openPanel === "notifications" && (
        <NotificationsPanel
          friends={state.friends}
          channels={Object.values(state.channels)}
          onClose={() => dispatch({ kind: "close_panel" })}
        />
      )}

      {/* 61-2: message search over what this client holds. */}
      {state.openPanel === "search" && (
        <SearchPanel
          activeChannelID={state.activeChannelID}
          messagesByChannel={state.messages}
          channelNames={panelChannelNames}
          handles={panelHandles}
          ownUserID={state.user?.id ?? null}
          historyComplete={
            !!state.activeChannelID && !!state.historyComplete[state.activeChannelID]
          }
          deep={deepSearch?.progress ?? null}
          onStartDeep={startDeepSearch}
          onStopDeep={stopDeepSearch}
          onOpenResult={onOpenSearchResult}
          onClose={() => dispatch({ kind: "close_panel" })}
        />
      )}

      {state.openPanel === "friends" && (
        <FriendsPanel
          state={state.friendsPanel}
          friends={state.friends.map((f) => ({ userID: f.userID, handle: f.handle }))}
          pendingIncoming={state.pendingIncoming}
          pendingOutgoing={state.pendingOutgoing}
          onClose={() => dispatch({ kind: "close_panel" })}
          onAddFormChange={(v) => dispatch({ kind: "friends_add_input_change", value: v })}
          onAddSubmit={handleFriendAddSubmit}
          onAddUser={handleFriendAddByID}
          onClearAddError={() => dispatch({ kind: "friends_add_clear_error" })}
          onAccept={handleFriendAccept}
          onDecline={handleFriendDecline}
          onRemove={handleFriendRemove}
          blocked={state.blocked}
          onUnblock={handleFriendUnblock}
          onTabChange={(tab) => dispatch({ kind: "friends_panel_tab_change", tab })}
          onRefresh={handleFriendsRefresh}
        />
      )}
            {state.openPanel === "invites" && (
        <InvitesPanel
          state={state.myInvites}
          onClose={() => dispatch({ kind: "close_panel" })}
          onCreateFormChange={(field, value) =>
            dispatch({ kind: "invites_create_form_change", field, value })
          }
          onCreateSubmit={onCreateInvite}
          onRevoke={onRevokeInvite}
          onClearRevokeError={() => dispatch({ kind: "invites_revoke_error_cleared" })}
          onRefresh={refreshInvites}
        />
      )}

      {/* 42-8: the cross-channel thread inbox. Row click switches channel and
          opens the thread in ONE action -- set_active_channel clears openThread,
          so two dispatches would only work by ordering luck. ThreadPanel and the
          existing fetch_thread effect do the rest. */}
      {state.openPanel === "threads" && (
        <ThreadInboxPanel
          active={state.threadInboxActive}
          agedUnread={state.threadInboxAgedUnread}
          loaded={state.threadInboxLoaded}
          hasMoreActive={state.threadInboxHasMoreActive}
          unreadTotal={threadsNeedingYou}
          windowHours={state.threadInboxWindowHours}
          threadSeen={state.threadSeen}
          mentions={state.threadMentions}
          ownUserID={state.user?.id ?? null}
          channelNames={panelChannelNames}
          handles={panelHandles}
          threadLines={threadInboxLines}
          onOpenThread={(channelID, threadID) => {
            dispatch({ kind: "open_thread_from_inbox", channelID, threadID });
            dispatch({ kind: "close_panel" });
          }}
          onMarkAllRead={(rows) => {
            // 45-3: one mark_thread_read per row -- the same frame reading the
            // thread sends, so the cursor lands in the same place and reaches
            // this user's other devices the same way. The local bump is
            // optimistic; each ack carries the server's clamped value.
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            for (const r of rows) {
              c.send<MarkThreadReadPayload>(TypeMarkThreadRead, {
                channel_id: r.channelID,
                thread_id: r.threadID,
                seq: r.lastReplySeq,
              });
              markThreadReadSentRef.current.set(r.threadID, r.lastReplySeq);
              dispatch({
                kind: "thread_seen_bump",
                threadID: r.threadID,
                seq: r.lastReplySeq,
              });
            }
          }}
          onLoadMore={() => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const oldest = state.threadInboxActive[state.threadInboxActive.length - 1];
            if (!oldest) return;
            inboxPagingRef.current = true;
            c.send<ThreadInboxPayload>(TypeThreadInbox, {
              before_ts: oldest.lastReplyTS.getTime(),
              limit: 50,
            });
          }}
          onClose={() => dispatch({ kind: "close_panel" })}
        />
      )}
      {state.openPanel === "members" && activeChannel && (
        <MembersPanel
          channelID={state.activeChannelID ?? ""}
          avatars={state.activeChannelID ? (state.avatars[state.activeChannelID] ?? {}) : {}}
          attachmentController={attControllerRef.current ?? undefined}
          presence={state.presence} // 115-7
          channelName={displayName(activeChannel, state.user?.id ?? null)}
          members={activeChannel.members ?? []}
          recipients={memberRecipients}
          ownUserID={state.user?.id ?? null}
          weHoldKey={
            state.activeChannelID
              ? keyStatus[state.activeChannelID] === "ready"
              : false
          }
          loading={membersLoading}
          resharing={resharing}
          isCreator={
            activeChannel.createdBy != null &&
            activeChannel.createdBy === (state.user?.id ?? null)
          }
          currentKeyVersion={activeChannel.currentKeyVersion}
          rotationPending={activeChannel.rotationPending}
          rotating={rotating}
          isDM={activeChannel.isDM}
          onRemoveMember={onRemoveMember}
          addableFriends={state.friends.filter(
            (fr) => !activeChannel.memberIDs.includes(fr.userID),
          )}
          onAddMember={onAddMember}
          hueForHandle={nickHueForHandle}
          selfHue={ownNickHue}
          verification={memberVerify}
          verificationLoading={verifyLoading}
          keyProvenance={describeKeyProvenance(keyProv, (id) =>
            activeChannel.members.find((m) => m.userID === id)?.handle ?? null,
          )}
          onMarkVerified={onMarkVerified}
          onReshare={onReshareKey}
          onRotate={onRotateKey}
          onRefresh={() => {
            void refreshMemberKeyStatus();
            void refreshVerification();
          }}
          onClose={() => {
            // 148-4: The panel mounts again on the next open, with the picker closed.
            setMembersAddNonce(0);
            dispatch({ kind: "close_panel" });
          }}
          onOpenGuestInvites={isTemporaryRoomOwner ? () => setGuestInvitesOpen(true) : undefined}
          startAddingNonce={membersAddNonce}
          // 148-4: Opens the friends panel on its "add" tab.
          onAddFriend={() => {
            dispatch({ kind: "friends_panel_tab_change", tab: "add" });
            dispatch({ kind: "open_panel", panel: "friends" });
          }}
          onEndRoom={isTemporaryRoomOwner ? openEndRoom : undefined}
        />
      )}
      <ConfirmModal
        open={endRoom !== null}
        title="End this room now?"
        body={
          <>
            <p>
              "{endRoom?.name}" and everything in it is deleted for everyone now, before its
              timer runs out. Guests are disconnected and their links stop working. This
              cannot be undone.
            </p>
            {endRoomError && <div class="chalk-modal-error">{endRoomError}</div>}
          </>
        }
        confirmLabel="End room"
        danger
        busy={endRoomBusy}
        onConfirm={() => void confirmEndRoom()}
        onCancel={() => setEndRoom(null)}
      />
      {guestInvitesOpen && activeChannel && (
        <EphemeralInviteModal
          channelName={displayName(activeChannel, state.user?.id ?? null)}
          listInvites={listGuestInvites}
          mintInvite={mintGuestInvite}
          revokeInvite={revokeGuestInvite}
          onClose={() => setGuestInvitesOpen(false)}
        />
      )}
      {state.openPanel === "governance" && activeChannel && !activeChannel.isDM && (
        <GovernancePanel
          channelName={displayName(activeChannel, state.user?.id ?? null)}
          mode={activeChannel.governanceMode}
          isOwner={
            activeChannel.createdBy != null &&
            activeChannel.createdBy === (state.user?.id ?? null)
          }
          ownUserID={state.user?.id ?? null}
          createdBy={activeChannel.createdBy}
          members={activeChannel.members ?? []}
          addableFriends={state.friends.filter(
            (fr) => !activeChannel.memberIDs.includes(fr.userID),
          )}
          proposals={state.proposals[activeChannel.id] ?? []}
          loading={false}
          onSetMode={onGovSetMode}
          onProposeDictator={onGovProposeDictator}
          onPropose={onGovPropose}
          onVote={onGovVote}
          onCancel={onGovCancel}
          onRefresh={() => {
            void onGovListProposals();
          }}
          onClose={() => dispatch({ kind: "close_panel" })}
        />
      )}
      {/* 111-9: the banner editor. Sits with the other modals rather than
          inside the sidebar that opens it -- it outlives the context menu,
          and its save is an ordinary update_channel from here. */}
      {bannerEditor && attControllerRef.current && (
        <BannerEditor
          key={bannerEditor.channelID + bannerEditor.layout.attachmentID}
          channelID={bannerEditor.channelID}
          initial={bannerEditor.layout}
          localURL={bannerEditor.localURL}
          controller={attControllerRef.current}
          fresh={bannerEditor.fresh}
          onUpload={(file) => uploadBannerImage(bannerEditor.channelID, file)}
          onCancel={closeBannerEditor}
          onSave={(layout) => {
            const c = clientRef.current;
            if (c && c.isOpen()) {
              // The whole layout in one frame: the editor is a single
              // decision, and half-saving it would leave a picture framed
              // by a mixture of two people's choices.
              c.send<UpdateChannelPayload>(
                TypeUpdateChannel,
                {
                  channel_id: bannerEditor.channelID,
                  banner: {
                    attachment_id: layout.attachmentID,
                    fit: layout.fit,
                    focus_x: layout.focusX,
                    focus_y: layout.focusY,
                    zoom: layout.zoom,
                    height: layout.height,
                    bleed: layout.bleed,
                  },
                },
                "upch-" + Date.now(),
              );
            }
            closeBannerEditor();
          }}
        />
      )}

      {/* 112-6: the one-time ask, and the picker it opens. The input lives
          here rather than in the dialog so the dialog can close the moment it
          is answered. */}
      <input
        ref={nudgeInputRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="avatar-nudge-input"
        onChange={(e) => {
          const input = e.target as HTMLInputElement;
          const file = input.files?.[0] ?? null;
          input.value = "";
          if (!file) return;
          const reason = avatarRejectReason(file.type, file.size);
          if (reason) {
            setAvatarBusy(reason);
            window.setTimeout(() => setAvatarBusy(null), 4000);
            return;
          }
          setAvatarPick({ url: URL.createObjectURL(file) });
        }}
      />
      {whatsNewOpen && (
        <WhatsNewNudge
          // Opened on its own it shows what is unread; reopened from the
          // about panel (everything read) it shows the whole list.
          entries={whatsNewUnread.length > 0 ? whatsNewUnread : unreadWhatsNew(0)}
          read={whatsNewUnread.length === 0}
          onRead={markWhatsNew}
          onClose={() => {
            whatsNewDismissedRef.current = true;
            setWhatsNewOpen(false);
          }}
        />
      )}
      {nudgeOpen && (
        <AvatarNudge
          onDismiss={answerNudge}
          onChoose={() => {
            answerNudge();
            nudgeInputRef.current?.click();
          }}
        />
      )}

      {/* 112-2: choosing which square of a picture is your face, in the
          cropper 111-13 already built. Applying prepares a 96x96 square and
          fans it out to every channel. */}
      {avatarPick && (
        <div
          class="chalk-modal-backdrop chalk-modal-backdrop--over"
          data-testid="avatar-crop-backdrop"
        >
          <div
            class="chalk-modal chalk-modal--wide"
            role="dialog"
            aria-label="profile picture"
            data-testid="avatar-crop"
          >
            <header class="chalk-modal-header">
              <h2>profile picture</h2>
              <button
                type="button"
                class="chalk-modal-close"
                aria-label="close"
                data-testid="avatar-crop-close"
                onClick={() => {
                  URL.revokeObjectURL(avatarPick.url);
                  setAvatarPick(null);
                }}
              >
                ×
              </button>
            </header>
            <div class="chalk-modal-body">
              <BannerCropper
                url={avatarPick.url}
                busy={!!avatarBusy}
                // 112-7: a picture used whole is a normal answer here -- the
                // square is cover-cropped from whatever region is chosen,
                // and requiring a crop made the whole flow impossible to
                // finish without one.
                allowWhole
                applyLabel="use picture"
                onCancel={() => {
                  URL.revokeObjectURL(avatarPick.url);
                  setAvatarPick(null);
                }}
                onApply={(rect) => {
                  const url = avatarPick.url;
                  setAvatarBusy("preparing…");
                  void (async () => {
                    try {
                      const img = new Image();
                      await new Promise<void>((resolve, reject) => {
                        img.onload = () => resolve();
                        img.onerror = () => reject(new Error("could not read that image"));
                        img.src = url;
                      });
                      const square = await prepareAvatar(img, rect);
                      URL.revokeObjectURL(url);
                      setAvatarPick(null);
                      await fanOutAvatar(square);
                    } catch (err) {
                      setAvatarBusy(err instanceof Error ? err.message : "failed");
                      window.setTimeout(() => setAvatarBusy(null), 4000);
                    }
                  })();
                }}
              />
            </div>
          </div>
        </div>
      )}

      {state.openPanel === "profile" && state.me && (
        <ProfilePanel
          me={state.me}
          emailChange={state.emailChange}
          serverSealed={clientRef.current?.isSealed() ?? false}
          pushEnabled={state.authConfig?.push_enabled ?? false}
          reviewMode={state.authConfig?.review_mode ?? false}
          onAccountDeleted={handleAccountDeleted}
          pushClient={() => clientRef.current}
          onClose={() => dispatch({ kind: "close_panel" })}
          onEmailChangeDraft={(value) =>
            dispatch({ kind: "email_change_draft_change", value })
          }
          onEmailChangeSubmit={onStartEmailChange}
          onEmailChangeDismiss={() => dispatch({ kind: "email_change_dismissed" })}
          onRefresh={refreshProfile}
          onOpenNotificationRules={() => dispatch({ kind: "open_panel", panel: "notifications" })}
          refreshing={state.profileRefreshing}
          serverVersion={state.serverVersion} // 39-1
          serverCommit={state.serverCommit}
          onOpenWhatsNew={() => setWhatsNewOpen(true)} // 116-2
          theme={state.prefs.theme ?? "green"}
          onSetTheme={(t) => {
            // Phase 9.7b: send prefs_set; server merges, acks, and
            // fans out to other devices. Local cache updates via
            // prefs_set_ack arriving back (state.prefs.theme then
            // changes, the theme-application effect re-fires).
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            c.send(TypePrefsSet, { patch: { theme: t } });
          }}
          // 112-2: the picture. The panel picks; App crops, encrypts per
          // channel and fans out.
          onPickAvatar={(file) => {
            const reason = avatarRejectReason(file.type, file.size);
            if (reason) {
              setAvatarBusy(reason);
              window.setTimeout(() => setAvatarBusy(null), 4000);
              return;
            }
            setAvatarPick({ url: URL.createObjectURL(file) });
          }}
          onRemoveAvatar={() => void fanOutAvatar(null)}
          avatarSet={ownAvatarSet}
          // 115-6: the frame is one PUT and a local patch; the directory
          // omits the caller, so state.me is the only copy of your own.
          onSetAvatarFrame={async (frame) => {
            const stored = await setAvatarFrame(frame);
            dispatch({ kind: "me_avatar_frame_set", frame: stored });
          }}
          // 152-2: one PUT and a local patch, the same as for the frame.
          onSetPersona={async (persona) => {
            const stored = await setPersona(persona);
            dispatch({ kind: "me_persona_set", persona: stored });
          }}
          avatarBusy={avatarBusy}
          chatPrefs={selectChatPrefs(state.prefs)}
          onSetChatPref={(key, value) => {
            // Phase 9.7d: merge a single chat-pref key. The patch is
            // shaped {chat: {[key]: value}}; server's JSONB || does
            // a SHALLOW merge, so we must include the full chat
            // object with the new value (not just the diff) to
            // avoid wiping other chat prefs. Reconstruct from the
            // current resolved prefs.
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const current = selectChatPrefs(state.prefs);
            const next = { ...current, [key]: value };
            c.send(TypePrefsSet, { patch: { chat: next } });
          }}
          onSetUserColors={(rules) => {
            // Phase 9.7e: replace the userColors array. Same JSONB
            // shallow-merge trick: ship the full chat object.
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const current = selectChatPrefs(state.prefs);
            const next = { ...current, userColors: rules };
            c.send(TypePrefsSet, { patch: { chat: next } });
          }}
          // 53-1: same shallow-merge rule as the chat block -- the whole
          // parkingLot object goes over, not the changed key.
          parkingLot={parking}
          onSetParkingLot={(next) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            c.send(TypePrefsSet, { patch: { parkingLot: next } });
          }}
          // 54-3: same shallow-merge rule -- the whole roster object goes
          // over, so 54-4's group overrides won't get wiped by this toggle.
          rosterGroupingEnabled={selectRosterPrefs(state.prefs).groupingEnabled}
          onSetRosterGrouping={(enabled) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const current = selectRosterPrefs(state.prefs);
            c.send(TypePrefsSet, { patch: { roster: { ...current, groupingEnabled: enabled } } });
          }}
          // 134-1: chaos mode. Whole roster object over the wire, as above.
          rosterChaos={selectRosterPrefs(state.prefs).chaos}
          onSetRosterChaos={(enabled) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const current = selectRosterPrefs(state.prefs);
            c.send(TypePrefsSet, { patch: { roster: { ...current, chaos: enabled } } });
          }}
          // 106-3: full vs short channel names in the roster. Whole roster
          // object over the wire, as above.
          rosterNameStyle={selectRosterPrefs(state.prefs).nameStyle}
          onSetRosterNameStyle={(style) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            const current = selectRosterPrefs(state.prefs);
            c.send(TypePrefsSet, { patch: { roster: { ...current, nameStyle: style } } });
          }}
          // 114-2: the account default for the order channels come in
          // inside a group. Goes through writeRosterOrder like the rest of
          // the order state, so it is pruned and size-checked on the way.
          rosterChannelSort={selectRosterPrefs(state.prefs).channelSort}
          onSetRosterChannelSort={(mode) => {
            writeRosterOrder((order) => ({ ...order, channelSort: mode }));
          }}
          onClearImageCache={() => clearAttachmentCache()}
          pinStatus={pinStatus}
          giphyPref={selectGiphyPref(state.prefs)}
          onSetGiphyPref={sendGiphyPref}
          onRequestEnableGiphy={() => setGiphyConsentOpen(true)}
          linkPreviewPref={selectLinkPreviewPref(state.prefs)}
          onSetLinkPreviewPref={sendLinkPreviewPref}
          onRequestEnableLinkPreview={() => setLinkPreviewConsentOpen(true)}
          linkPreviewServerDomains={state.authConfig?.linkpreview_domains ?? []}
          linkPreviewOverrides={state.prefs?.linkpreviewDomains}
          // Sent whole like every other prefs object -- JSONB shallow merge.
          onSetLinkPreviewDomains={(next) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            c.send(TypePrefsSet, { patch: { linkpreviewDomains: next } });
          }}
          linkPreviewHide={state.prefs?.linkpreviewHideCards === true}
          onSetLinkPreviewHide={(hide) => {
            const c = clientRef.current;
            if (!c || !c.isOpen()) return;
            c.send(TypePrefsSet, { patch: { linkpreviewHideCards: hide } });
          }}
          onOpenMicSettings={() => setMicSettingsOpen(true)}
        />
      )}

      {micSettingsOpen && (
        <MicSettingsDialog
          onClose={() => setMicSettingsOpen(false)}
          voicePrefs={voicePrefs}
          onVoicePrefsChange={sendVoicePrefs}
        />
      )}
    </div>
  );
}

// displayName picks the visible label for a channel. For DMs we render
// "@<other-user-prefix>"; for everything else the channel's name as-is.
export function displayName(ch: ChannelSummary, ownUserID: string | null): string {
  // phase 08c: prefer member handle from server
  if (ch.isDM && ownUserID && ch.members && ch.members.length > 0) {
    const otherMember = ch.members.find((m) => m.userID !== ownUserID);
    if (otherMember && otherMember.handle) {
      return "@" + otherMember.handle;
    }
    if (otherMember) {
      return "@" + otherMember.userID.slice(-8);
    }
  }
  if (ch.isDM && ownUserID) {
    const other = ch.memberIDs.find((id) => id !== ownUserID);
    if (other) {
      return "@" + other.slice(-8);
    }
    return "@you";
  }
  return ch.name;
}
