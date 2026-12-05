// VoiceCallPanel (Phase 30, slices 30-5 + 30-5c): the in-room view of THE
// voice session.
//
// 30-5c moved call OWNERSHIP to the app-level voiceSession singleton (the
// Discord behavior: the call survives browsing; VoiceSinks carries the audio
// everywhere). This panel is now a pure VIEW:
//
//   * it renders the 30-5 stage (big tile + filmstrip, click-to-pin focus,
//     roster-driven "connecting…" honesty, control bar, debug drawer) when
//     the session is in THIS channel -- or, for group calls of three or
//     more (63-1), a grid of identical tiles (voice/grid.ts); a live screen
//     share brings the spotlight back, as does clicking a grid tile, and
//     96-2's control-bar toggle overrides the lot
//   * when the session is in a DIFFERENT room, it says so and offers the
//     lobby (joining here moves you -- one call at a time)
//   * unmount does NOT leave; lifecycle edges (WS loss, removal, logout)
//     are app-level session events
//   * NO audio elements here -- remote audio is rendered exactly once, in
//     VoiceSinks; duplicating it would double the output
//
// Click-to-join (Addendum C "click-to-join voice rooms", core) lives in an
// App-level effect keyed off keyStatus, triggered by the sidebar's onSelect
// dispatching set_active_channel; it fires whether the channel key was
// already ready (revisit) or becomes ready asynchronously (first visit), so
// both cases auto-join -- but only once per selection, so hanging up while
// still viewing the room stays hung up. The lobby buttons remain for the
// camera variant, for retry after errors, and to rejoin after leaving
// without switching channels first.

import { voiceReport } from "../voice/call-report";
import { Avatar } from "./Avatar"; // 112-4
import type { AttachmentController } from "../attachments/pipeline"; // 112-4
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ChannelSummary, VoiceParticipant } from "../state/types";
import type { WSClient } from "../ws-client";
import type { ChannelCrypto } from "../crypto/channel-crypto";
import {
  voiceSession,
  type ScreenShareMode,
  type VoiceSessionSnap,
} from "../voice/session";
import { useVoiceSession } from "./VoiceDock";
import { ChannelGlyph } from "./icons";
import type { VoiceSessionDiagnostics } from "../voice/session";
import { useNetPrefs } from "../voice/net-prefs";
import { MAX_PEER_VOLUME } from "../voice/boost"; // 119-1
import { boardOpen, closeBoard, openBoard, subscribeBoard, syncBoard } from "../voice/board"; // 120-1
import {
  closeTilePopout,
  openTilePopout,
  popoutKeys,
  subscribePopouts,
  syncTilePopouts,
} from "../voice/pip";
import { gridPlan, isCrowded, resolveStageMode, videoGrid, type VoiceLayout } from "../voice/grid";
import { railTiles, type RailTile } from "../voice/rail-tiles";
import { CamIcon, DeafIcon, MicOffIcon, ScreenIcon } from "./VoiceBadges";

/** Stats refresh cadence while the drawer is open. Passive getStats reads
 * only (the Addendum D rule: nothing in-call may compete with media). */
const DEBUG_STATS_INTERVAL_MS = 2_000;

interface Props {
  // 112-4: this channel's profile pictures, by user. A call tile already
  // draws a circle with an initial in it; the picture fills that circle
  // instead when there is one.
  avatars?: Record<string, string>;
  attachmentController?: AttachmentController;
  channel: ChannelSummary;
  selfUserID: string;
  selfDeviceID: string;
  /** Live refs from App -- read .current at call time (reconnect-safe). */
  client: { current: WSClient | null };
  cc: { current: ChannelCrypto | null };
  /** Reducer-owned occupancy for this channel (joined/left/state pushes). */
  roster: VoiceParticipant[];
  /** Composer-style gate: signaling needs the channel space key. */
  keyReady: boolean;
  /** 66-5: round-trip time in the corner of each remote tile (prefs.voice). */
  showLatency: boolean;
  /** 118-1: may a pop-out take the browser's floating window? Off = plain. */
  popoutsOnTop?: boolean;
}

/**
 * describeJoinError (30-6): map the server's voice error codes (the request
 * rejection arrives as "code: message") to actionable phrasing. Unknown
 * codes pass through untouched.
 */
export function describeJoinError(raw: string): string {
  if (raw.startsWith("voice_room_full")) {
    return "room is full (server participant cap) — try again when someone leaves";
  }
  if (raw.startsWith("voice_disabled")) {
    return "voice is disabled on this server (CHALK_VOICE_ENABLED)";
  }
  if (raw.startsWith("voice_device_conflict")) {
    return "you are already in this room from another device — leave there first";
  }
  return raw;
}

// 66-5: where a round trip stops being invisible and where it starts costing
// you the conversation. Round numbers on purpose -- the badge is a traffic
// light, not a measurement, and the debug drawer is there for the real figure.
const RTT_WARN_MS = 150;
const RTT_BAD_MS = 300;

function rttSeverityClass(ms: number): string {
  if (ms >= RTT_BAD_MS) return " chalk-voice-rtt--bad";
  if (ms >= RTT_WARN_MS) return " chalk-voice-rtt--warn";
  return "";
}

function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function VoiceCallPanel({
  channel,
  selfUserID,
  selfDeviceID,
  client,
  cc,
  roster,
  keyReady,
  showLatency,
  popoutsOnTop,
  avatars, // 112-4
  attachmentController,
}: Props) {
  const snap = useVoiceSession();
  // 30-5 stage focus: null = automatic; a key = user-pinned. View-local --
  // pinning is a "what am I looking at" concern, not call state.
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  // 96-1: grid vs spotlight. "auto" is the 63-1 rule; the bar's toggle and a
  // click on a grid tile record a standing choice. View-local and per visit:
  // it is about this stage, not about the account.
  const [layout, setLayout] = useState<VoiceLayout>("auto");
  const [nowTick, setNowTick] = useState(0);
  const [debugOpen, setDebugOpen] = useState(false);
  // 45-5: the tile blown up in the in-app expanded view -- the fallback for
  // engines without document PiP. Held by KEY, not by value: the tile is
  // re-resolved from the stage every render, so a stream swap or a peer
  // leaving can't leave a frozen copy on screen.
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  // Tiles currently showing in windows of their own. Owned by the pip module,
  // not by this panel: a pop-out outlives the panel (browse to a text channel
  // and this unmounts), so the panel only mirrors the module's set.
  const [popped, setPopped] = useState<string[]>(() => popoutKeys());
  const [diag, setDiag] = useState<VoiceSessionDiagnostics | null>(null);
  const [copied, setCopied] = useState(false);
  // Per-device transport knobs. Saving pushes them into the live call (the
  // session subscribes for as long as a call runs).
  const [net, setNet] = useNetPrefs();

  const selfKey = selfUserID + ":" + selfDeviceID;
  // 149-5: In a DM, the handle of the friend, or the first 8 characters of the
  // user id if the handle is empty. The bar shows it. Otherwise null.
  const dmPeerMember = channel.isDM ? channel.members?.find((m) => m.userID !== selfUserID) : undefined;
  const dmPeer = dmPeerMember ? dmPeerMember.handle || dmPeerMember.userID.slice(0, 8) : null;
  const hereInCall = snap.phase === "in-call" && snap.channelID === channel.id;
  const hereJoining = snap.phase === "joining" && snap.channelID === channel.id;
  const elsewhere = snap.phase !== "idle" && snap.channelID !== channel.id;

  const handleFor = (userID: string): string => {
    if (userID === selfUserID) return "you";
    const m = (channel.members ?? []).find((x) => x.userID === userID);
    return m?.handle || userID.slice(0, 8);
  };

  // Duration ticker while viewing the live room.
  useEffect(() => {
    if (!hereInCall) return;
    const id = window.setInterval(() => setNowTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [hereInCall]);

  // Debug drawer poll: the 30-4c diagnostics blob (per-peer selected-pair
  // stats + the event ring) refreshed while open. Passive getStats reads
  // only (the Addendum D rule: nothing in-call may compete with media).
  //
  // 66-5: the latency overlay reads the same blob on the same timer -- one
  // poll, whichever of the two wants it. The rest of the blob (a bounded
  // event ring, a handful of numbers) costs nothing next to the getStats
  // call both need anyway.
  useEffect(() => {
    if ((!debugOpen && !showLatency) || !hereInCall) return;
    let live = true;
    const poll = () => {
      void voiceSession.diagnostics().then((d) => {
        if (live) setDiag(d);
      });
    };
    poll();
    const id = window.setInterval(poll, DEBUG_STATS_INTERVAL_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [debugOpen, showLatency, hereInCall]);

  // 66-5: peer key -> last measured round trip. Absent while the first poll is
  // in flight, and for a peer whose pair has no rtt yet -- the badge is simply
  // not drawn, which is more honest than a zero.
  const rttByKey = useMemo(() => {
    const out: Record<string, number> = {};
    if (!showLatency) return out;
    for (const p of diag?.call?.peers ?? []) {
      if (typeof p.pair?.rttMs === "number") out[p.key] = p.pair.rttMs;
    }
    return out;
  }, [showLatency, diag]);

  // 97-1: the drawer's two halves -- the live call's config/stats (null while
  // idle) and the session-level event ring that outlives every call.
  const callDiag = diag?.call ?? null;
  const adaptive = callDiag?.adaptive;
  const blurDiag = callDiag?.blur;
  const peerDiags = callDiag?.peers ?? [];
  const diagEvents = diag?.events ?? [];

  const join = () =>
    void voiceSession.join({
      channelID: channel.id,
      channelName: channel.name,
      selfUserID,
      selfDeviceID,
      client,
      cc,
    });

  // A transport change only reaches peers that connect after it (a browser
  // reads iceTransportPolicy while gathering). Leaving and rejoining rebuilds
  // every peer connection, which is the honest way to apply it to a live room.
  const rejoin = async () => {
    await voiceSession.leave();
    join();
  };

  const [localNote, setLocalNote] = useState<string | null>(null);
  useEffect(() => setLocalNote(null), [hereInCall, channel.id]);

  const copyDiagnostics = async () => {
    // 97-1: the blob is never null now, and its events span the session --
    // a report copied after a reconnect still shows what led up to it.
    const report = {
      ...(await voiceReport()),
      channelID: channel.id,
      channelName: channel.name,
      self: selfKey,
      roster,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setLocalNote("clipboard write failed — copy from the console instead");
      console.log("[chalk voice diagnostics]", report);
    }
  };

  // ---- stage model (30-5) --------------------------------------------------
  //
  // One entry per participant the ROSTER says is in the room (self included),
  // enriched with a media stream when the mesh has delivered one. A roster
  // entry without a stream renders as "connecting…" -- the honest state.
  // The list comes from railTiles (133-8).


  const stageTiles: StageTile[] = useMemo(
    () => (hereInCall ? railTiles(snap, roster, selfUserID, selfDeviceID) : []),
    // nowTick keeps hasLiveVideo honest as tracks start/stop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hereInCall, roster, snap.tiles, snap.localStream, snap.localScreenStream, snap.screenHidden, snap.camOn, nowTick],
  );

  const focusedKey: string | null = useMemo(() => {
    if (stageTiles.length === 0) return null;
    if (pinnedKey && stageTiles.some((t) => t.key === pinnedKey)) return pinnedKey;
    // 30-7a (B5): a screen share is the primary tile -- remote first.
    const screen =
      stageTiles.find((t) => t.isScreen && !t.isSelf && t.hasLiveVideo) ??
      stageTiles.find((t) => t.isScreen && t.hasLiveVideo);
    if (screen) return screen.key;
    const remoteVideo = stageTiles.find((t) => !t.isSelf && t.hasLiveVideo);
    if (remoteVideo) return remoteVideo.key;
    const remote = stageTiles.find((t) => !t.isSelf);
    if (remote) return remote.key;
    return stageTiles[0].key;
  }, [stageTiles, pinnedKey]);

  const focused = stageTiles.find((t) => t.key === focusedKey) ?? null;
  const strip = stageTiles.filter((t) => t.key !== focusedKey);

  // 133-9: the stage mode follows the media, not the head count. Without live
  // video, everyone is a card. With cameras, the cameras are 16:9 tiles above
  // the cards. A live share takes the spotlight. The bar's toggle (96-1) can
  // force the grid or the spotlight, but not when no video is live.
  const mode = resolveStageMode(layout, stageTiles);
  const gridMode = mode === "grid";
  const grid = gridPlan(stageTiles.length);
  const videoTiles = stageTiles.filter((t) => t.hasLiveVideo);
  const audioTiles = stageTiles.filter((t) => !t.hasLiveVideo);

  const panelRef = useRef<HTMLDivElement>(null);
  // 133-12: measure the height that the camera grid can have, and write it to
  // the panel as --voice-media-h. The CSS caps the grid width from it. The
  // value is the current height of the grid, plus the height of the scratchpad
  // above its floor, minus the height that the stage clips now, rounded down,
  // minus MEDIA_SAFETY_PX. A change of
  // the grid moves the scratchpad by the same amount in the other direction,
  // so the value settles in one pass. A change of 2px or less is ignored,
  // which ends the feedback loop. The effect does nothing without
  // ResizeObserver, and when there is no camera grid (cards only, spotlight).
  // 149-5: A DM call has no scratchpad. In that case the grid grows by the
  // free height below the last child of the stage, minus MEDIA_SAFETY_PX.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const main = panel?.closest<HTMLElement>(".chalk-main--voice");
    if (!panel || !main || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const stage = panel.querySelector<HTMLElement>(".chalk-voice-stage");
      const media = panel.querySelector<HTMLElement>(".chalk-voice-videos, .chalk-voice-grid");
      const feed = main.querySelector<HTMLElement>(".chalk-messages--ephemeral");
      // 149-5: the DM branch, with no scratchpad feed.
      if (stage && media && !feed && main.classList.contains("chalk-main--dmcall")) {
        const last = stage.lastElementChild as HTMLElement | null;
        const pad = parseFloat(getComputedStyle(stage).paddingBottom) || 0;
        const free = last
          ? stage.getBoundingClientRect().bottom - pad - last.getBoundingClientRect().bottom
          : 0;
        const next = Math.max(MEDIA_MIN_PX, Math.floor(media.offsetHeight + free) - MEDIA_SAFETY_PX);
        const now = parseFloat(panel.style.getPropertyValue("--voice-media-h")) || 0;
        if (Math.abs(next - now) > 2) panel.style.setProperty("--voice-media-h", `${next}px`);
        return;
      }
      if (!stage || !media || !feed) {
        panel.style.removeProperty("--voice-media-h");
        return;
      }
      const floor = Math.max(
        parseFloat(getComputedStyle(feed).minHeight) || 0,
        feed.classList.contains("chalk-messages--empty") ? MEDIA_EMPTY_FLOOR_PX : MEDIA_FEED_FLOOR_PX,
      );
      const overflow = Math.max(0, stage.scrollHeight - stage.clientHeight);
      const slack = feed.offsetHeight - floor - overflow;
      const next = Math.max(MEDIA_MIN_PX, Math.floor(media.offsetHeight + slack) - MEDIA_SAFETY_PX);
      const now = parseFloat(panel.style.getPropertyValue("--voice-media-h")) || 0;
      if (Math.abs(next - now) > 2) panel.style.setProperty("--voice-media-h", `${next}px`);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(main);
    ro.observe(panel);
    schedule();
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [hereInCall, mode, videoTiles.length, stageTiles.length]);

  // Leaving the grid is a layout decision, so clicking a grid tile records
  // one: pin it AND stand the spotlight up. Clicking the big tile puts that
  // back -- but only when there is a pin to release, so a spotlight chosen
  // with the toggle is not undone by a click on the tile it is showing.
  const pinFromGrid = (key: string) => {
    setPinnedKey(key);
    setLayout("spotlight");
  };
  const unpin = () => {
    if (!pinnedKey) return;
    setPinnedKey(null);
    setLayout("auto");
  };
  // The toggle cycles auto, grid, spotlight, and back to auto (133-9). Before
  // 133-9 it flipped between the grid and the spotlight, and only unpinning
  // returned to auto. Switching to the grid or to auto drops the pin: a pinned
  // tile in a grid of equals is a promise the layout cannot keep, and leaving
  // it set would have it reappear the next time the spotlight came up.
  const toggleLayout = () => {
    if (layout === "spotlight") {
      setPinnedKey(null);
      setLayout("auto");
      return;
    }
    if (gridMode) {
      setLayout("spotlight");
      return;
    }
    setPinnedKey(null);
    setLayout("grid");
  };

  // A fresh room is a fresh stage: neither the pin nor the layout choice
  // follows you into the next call.
  useEffect(() => {
    setPinnedKey(null);
    setLayout("auto");
  }, [hereInCall, channel.id]);

  // ---- 45-5 / 47-4: pop tiles out -------------------------------------
  //
  // A window per tile, as many as you like: three faces and a screen share
  // side by side is the case this is for. Where no window can be had (a
  // blocked pop-up) the in-app expanded view stands in, one tile at a time.
  // Every view shows the SAME stream -- nothing is cloned, so a pop-out costs
  // no extra decode or bandwidth.
  const expanded = expandedKey
    ? (stageTiles.find((t) => t.key === expandedKey) ?? null)
    : null;

  useEffect(() => subscribePopouts(() => setPopped(popoutKeys())), []);

  // 120-1: the board -- every video tile in one window, arranged by hand.
  const [boardUp, setBoardUp] = useState(() => boardOpen());
  useEffect(() => subscribeBoard(() => setBoardUp(boardOpen())), []);
  const boardTiles = () =>
    stageTiles
      .filter((t) => t.stream && t.hasLiveVideo)
      .map((t) => ({
        key: t.key,
        stream: t.stream as MediaStream,
        label: popLabel(t),
        mirrored: t.isSelf && !t.isScreen,
      }));
  const toggleBoard = () => {
    if (boardUp) {
      closeBoard();
      return;
    }
    void openBoard(boardTiles(), window, { onTop: !!popoutsOnTop });
  };
  useEffect(() => {
    if (boardUp) syncBoard(boardTiles());
    // boardTiles reads stageTiles and the roster of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageTiles, boardUp]);
  // 120-2: a tile on the board rests in the main window the way a tile in
  // its own window does (47-11) -- the <video> unmounted, "popped out" in
  // its place -- so the same frames are not painted twice. Its per-tile
  // button goes with it: the way back is the bar's "pop out all", which
  // closes the board for everyone at once.
  const onBoard = (t: StageTile) => boardUp && !!t.stream && t.hasLiveVideo;
  const isOut = (t: StageTile) => popped.includes(t.key) || onBoard(t);
  const popOutFor = (t: StageTile) =>
    t.hasLiveVideo && !onBoard(t) ? () => popOut(t) : undefined;

  const popLabel = (tile: StageTile) =>
    handleFor(tile.userID) + (tile.isScreen ? " — screen" : "");

  // Video only: a pop-out of an audio-only peer would be a black rectangle,
  // and their audio is already playing through VoiceSinks either way.
  const popOut = (tile: StageTile) => {
    if (!tile.stream || !tile.hasLiveVideo) return;
    if (popped.includes(tile.key)) {
      closeTilePopout(tile.key);
      return;
    }
    void openTilePopout(tile.key, tile.stream, popLabel(tile), window, {
      onTop: !!popoutsOnTop,
    }).then((opened) => {
      if (!opened) setExpandedKey(tile.key);
    });
  };

  // Keep the open windows honest: one whose tile stopped showing video closes,
  // one whose stream was swapped mid-call follows the new stream.
  useEffect(() => {
    if (popped.length === 0) return;
    syncTilePopouts(
      stageTiles
        .filter((t) => t.stream && t.hasLiveVideo)
        .map((t) => ({ key: t.key, stream: t.stream as MediaStream, label: popLabel(t) })),
    );
    // popLabel is derived from the roster this render; re-running on tile
    // changes is enough to keep titles current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageTiles, popped]);

  // The expanded view follows the call: it closes when what it was showing
  // stops (peer left, share ended, camera off) and when the call itself does.
  useEffect(() => {
    if (expandedKey && !expanded?.hasLiveVideo) setExpandedKey(null);
  }, [expandedKey, expanded]);
  useEffect(() => {
    if (!hereInCall) setExpandedKey(null);
  }, [hereInCall]);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedKey(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // ---- render --------------------------------------------------------------

  const duration = snap.joinedAt ? fmtDuration(Date.now() - snap.joinedAt) : "00:00";
  void nowTick; // consumed by duration + stage recompute
  const error = snap.error ?? localNote;

  // 45-4, 133-10, 133-12: the one-line rule of the room's text, stated where
  // the text is. Someone who types here before anyone joins must know that
  // chalk does not keep the text. The CSS hides it while the scratchpad is
  // empty, because the empty state then gives the full explanation. In the
  // lobby it renders below the panel. In a call it renders in the bar, which
  // saves one row.
  // 149-5: A DM has no caption. A DM keeps its history, so the text is not
  // deleted when the last person leaves.
  const scratchCaption = channel.isDM ? null : (
    <div class="chalk-voice-scratch" data-testid="voice-scratch-note">
      <span class="chalk-voice-scratch-tag">scratchpad</span>
      <span>deleted for everyone when the last person leaves</span>
    </div>
  );

  return (
    <div ref={panelRef} class="chalk-voice-panel chalk-voice-panel--v5" data-testid="voice-panel">
      {!hereInCall ? (
        <div class="chalk-voice-lobby">
          {elsewhere && (
            <span class="chalk-voice-note" data-testid="voice-elsewhere">
              connected to{" "}
              <span class="chalk-chglyph chalk-chglyph--voice">
                <ChannelGlyph type="voice" />
              </span>
              {snap.channelName || "another room"} — joining here moves you
            </span>
          )}
          <button
            class="chalk-btn chalk-voice-joinbtn"
            disabled={hereJoining || !keyReady}
            onClick={() => join()}
            data-testid="voice-join"
          >
            {hereJoining ? "joining…" : "join voice"}
          </button>
          {!keyReady && <span class="chalk-voice-note">waiting for channel key…</span>}
          {roster.length === 0 && keyReady && !elsewhere && (
            <span class="chalk-voice-note">nobody in here yet — be the first</span>
          )}
        </div>
      ) : (
        <>
          <div class="chalk-voice-stage" data-stage-mode={mode} data-testid="voice-stage">
            {mode === "cards" || mode === "mixed" ? (
              <>
                {mode === "mixed" && (
                  <div
                    class="chalk-voice-videos"
                    data-count={videoTiles.length > 2 ? "many" : String(videoTiles.length)}
                    style={`--voice-video-cols: ${videoGrid(videoTiles.length).cols}; --voice-video-rows: ${videoGrid(videoTiles.length).rows}`}
                    data-testid="voice-videos"
                  >
                    {videoTiles.map((t) => (
                      <StagePeer
                        key={t.key}
                        tile={t}
                        grid
                        compact={videoTiles.length >= 3}
                        label={handleFor(t.userID)}
                        rttMs={rttByKey[t.key]}
                        onClick={() => pinFromGrid(t.key)}
                        onPopOut={popOutFor(t)}
                        poppedOut={isOut(t)}
                        snap={snap}
                        channel={channel}
                        selfUserID={selfUserID}
                        avatars={avatars}
                        attachmentController={attachmentController}
                      />
                    ))}
                  </div>
                )}
                {(mode === "cards" ? stageTiles : audioTiles).length > 0 && (
                  <div class="chalk-voice-cards" data-testid="voice-cards">
                    {(mode === "cards" ? stageTiles : audioTiles).map((t) => (
                      <StagePeer
                        key={t.key}
                        tile={t}
                        card
                        label={handleFor(t.userID)}
                        rttMs={rttByKey[t.key]}
                        snap={snap}
                        channel={channel}
                        selfUserID={selfUserID}
                        avatars={avatars}
                        attachmentController={attachmentController}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : gridMode ? (
              <div
                class={
                  "chalk-voice-grid" +
                  (isCrowded(stageTiles.length) ? " chalk-voice-grid--crowded" : "")
                }
                style={`--voice-grid-rows: ${grid.rows}`}
                data-testid="voice-grid"
              >
                {stageTiles.map((t) => (
                  <StagePeer
                    key={t.key}
                    tile={t}
                    grid
                    compact={stageTiles.length >= 3}
                    label={handleFor(t.userID)}
                    rttMs={rttByKey[t.key]}
                    onClick={() => pinFromGrid(t.key)}
                    onPopOut={popOutFor(t)}
                    poppedOut={isOut(t)}
                    snap={snap}
                    channel={channel}
                    selfUserID={selfUserID}
                    avatars={avatars}
                    attachmentController={attachmentController}
                  />
                ))}
                {Array.from({ length: grid.dummies }, (_, i) => (
                  <div
                    key={`dummy-${i}`}
                    class="chalk-voice-peer chalk-voice-peer--grid chalk-voice-peer--dummy"
                    data-testid="voice-tile-dummy"
                    aria-hidden="true"
                  />
                ))}
              </div>
            ) : (
              <>
                {focused && (
                  <div class="chalk-voice-big">
                    <StagePeer
                      tile={focused}
                      label={handleFor(focused.userID)}
                      rttMs={rttByKey[focused.key]}
                      big
                      onClick={unpin}
                      onPopOut={popOutFor(focused)}
                      poppedOut={isOut(focused)}
                      snap={snap}
                      channel={channel}
                      selfUserID={selfUserID}
                      avatars={avatars}
                      attachmentController={attachmentController}
                    />
                  </div>
                )}
                {strip.length > 0 && (
                  <div class="chalk-voice-strip" data-testid="voice-strip">
                    {strip.map((t) => (
                      <StagePeer
                        key={t.key}
                        tile={t}
                        label={handleFor(t.userID)}
                        rttMs={rttByKey[t.key]}
                        onClick={() => setPinnedKey(t.key)}
                        onPopOut={popOutFor(t)}
                        poppedOut={isOut(t)}
                        snap={snap}
                        channel={channel}
                        selfUserID={selfUserID}
                        avatars={avatars}
                        attachmentController={attachmentController}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div class="chalk-voice-bar" data-testid="voice-bar">
            <span class="chalk-voice-duration" data-testid="voice-duration" title="call duration">
              {duration}
            </span>
            {/* 149-5: the friend of a DM call, after the duration. */}
            {dmPeer && (
              <span class="chalk-voice-dmpeer" data-testid="voice-dm-peer">
                with @{dmPeer}
              </span>
            )}
            {snap.relayOnly && (
              <span
                class="chalk-voice-relay"
                title="iceTransportPolicy=relay (CHALK_VOICE_FORCE_RELAY)"
              >
                relay-only
              </span>
            )}
            {scratchCaption}
            <span class="chalk-voice-bar-spacer" />
            {snap.sharing && (
              <span class="chalk-voice-modes" data-testid="voice-share-modes">
                {(
                  [
                    ["motion", "game", "Smooth motion — holds FPS, drops resolution under pressure (game mode)"],
                    ["detail", "screen", "Sharp detail — holds resolution, drops FPS under pressure"],
                    ["text", "text", "Sharp text — holds resolution + AV1 screen-content tools when available (docs/code)"],
                  ] as [ScreenShareMode, string, string][]
                ).map(([mode, label, hint]) => (
                  <button
                    key={mode}
                    class={
                      "chalk-btn chalk-voice-ctl" +
                      (snap.shareMode === mode ? " chalk-voice-ctl--on" : "")
                    }
                    onClick={() => voiceSession.setShareMode(mode)}
                    title={hint}
                    data-testid={"voice-mode-" + mode}
                  >
                    {label}
                  </button>
                ))}
              </span>
            )}
            {/* 96-2: the layout, switchable rather than inferred. The 63-1
                rule is a good default and a bad law -- three people with one
                of them screen-sharing a terminal, or two people who want
                equal tiles, both want the other layout. Lit when the grid is
                what you are looking at, whether by rule or by choice. */}
            {/* 120-1: the whole call in a window of its own, tiles dragged
                and resized by hand. Lit while the board is open; a second
                press closes it. Only when there is video to show -- an
                audio-only board is a window of black. */}
            {stageTiles.some((t) => t.stream && t.hasLiveVideo) && (
              <button
                class={"chalk-btn chalk-voice-ctl" + (boardUp ? " chalk-voice-ctl--on" : "")}
                onClick={toggleBoard}
                data-testid="voice-board-toggle"
                aria-pressed={boardUp ? "true" : "false"}
                title={
                  boardUp
                    ? "close the call window"
                    : "open every video in one window of its own — drag a tile by its name, resize it by its corner"
                }
              >
                pop out all
              </button>
            )}
            {stageTiles.length > 1 && mode !== "cards" && (
              <button
                class={"chalk-btn chalk-voice-ctl" + (gridMode ? " chalk-voice-ctl--on" : "")}
                onClick={toggleLayout}
                data-testid="voice-layout-toggle"
                aria-pressed={gridMode ? "true" : "false"}
                title={
                  layout === "spotlight"
                    ? "switch back to the automatic layout"
                    : gridMode
                      ? "switch to the spotlight — one big tile, the rest in a strip"
                      : "switch to tiles — everyone the same size"
                }
              >
                tiles
              </button>
            )}
            <button
              class={"chalk-btn chalk-voice-ctl" + (debugOpen ? " chalk-voice-ctl--on" : "")}
              onClick={() => setDebugOpen((v) => !v)}
              data-testid="voice-debug-toggle"
              title="signaling + transport diagnostics"
            >
              debug
            </button>
          </div>

          {debugOpen && (
            <div class="chalk-voice-drawer" data-testid="voice-debug-drawer">
              <div class="chalk-voice-drawer-head">
                <span class="chalk-voice-drawer-title">diagnostics</span>
                <button class="chalk-btn chalk-voice-ctl" onClick={() => void copyDiagnostics()}>
                  {copied ? "copied ✓" : "copy report"}
                </button>
              </div>
              <div class="chalk-voice-drawer-knobs" data-testid="voice-net-knobs">
                <span class="chalk-voice-drawer-peer">transport</span>
                <button
                  class={
                    "chalk-btn chalk-voice-ctl" +
                    (net.transport === "relay" ? " chalk-voice-ctl--on" : "")
                  }
                  onClick={() =>
                    setNet({ transport: net.transport === "relay" ? "auto" : "relay" })
                  }
                  data-testid="voice-knob-relay"
                  title="Send everything through the TURN server instead of peer-to-peer. Hides your address from the others and gets through restrictive networks; costs the server bandwidth."
                >
                  relay only
                </button>
                <button
                  class={
                    "chalk-btn chalk-voice-ctl" + (net.ipv4Only ? " chalk-voice-ctl--on" : "")
                  }
                  onClick={() => setNet({ ipv4Only: !net.ipv4Only })}
                  data-testid="voice-knob-ipv4"
                  title="Ignore IPv6 paths on both sides. For a machine whose IPv6 interface (VM or VPN bridge) looks up but never connects."
                >
                  ipv4 only
                </button>
                <button
                  class={"chalk-btn chalk-voice-ctl" + (net.noHost ? " chalk-voice-ctl--on" : "")}
                  onClick={() => setNet({ noHost: !net.noHost })}
                  data-testid="voice-knob-nohost"
                  title="Ignore local-network paths, so a call never takes the LAN shortcut and your local addresses are not advertised."
                >
                  no lan
                </button>
                <span class="chalk-voice-note" data-testid="voice-knob-effective">
                  {callDiag ? `ice policy: ${callDiag.net.effectivePolicy}` : "ice policy: —"}
                  {callDiag?.forceRelay && " (server-forced)"}
                </span>
                <button
                  class="chalk-btn chalk-voice-ctl"
                  onClick={() => void rejoin()}
                  data-testid="voice-knob-rejoin"
                  title="Leave and come straight back, so the transport setting applies to peers you are already connected to"
                >
                  rejoin
                </button>
              </div>
              <div class="chalk-voice-drawer-stats">
                {/* 97-1: how often this session has been dropped and rejoined,
                    and when it last happened -- the first thing to read when
                    someone says "it reconnected on me". */}
                {diag && diag.reconnects > 0 && (
                  <div class="chalk-voice-drawer-pair" data-testid="voice-reconnect-line">
                    <span class="chalk-voice-drawer-peer">reconnects</span>{" "}
                    {diag.reconnects}
                    {diag.lastDrop &&
                      ` · last ${new Date(diag.lastDrop.t).toTimeString().slice(0, 8)} (${diag.lastDrop.cause})`}
                  </div>
                )}
                {adaptive && (
                  <div class="chalk-voice-drawer-pair" data-testid="voice-adaptive-line">
                    <span class="chalk-voice-drawer-peer">adaptive</span>{" "}
                    uplink≈{adaptive.uplinkKbps}kbps
                    {adaptive.probeKbps !== null && ` (probe ${adaptive.probeKbps})`}
                    {" · "}video {adaptive.videoBudgetKbps}kbps
                    {adaptive.screenTier !== null && (
                      <>
                        {" · "}screen {adaptive.screenTier} @
                        {adaptive.perScreenKbps}kbps
                      </>
                    )}
                    {adaptive.perCameraKbps > 0 &&
                      ` · cam ${adaptive.perCameraKbps}kbps`}
                  </div>
                )}
                {/* 52-3: what the blur is costing, and whether it has had to
                    thin out its segmentation to fit. The first place to look
                    when someone reports choppy video with blur on. */}
                {blurDiag && (
                  <div class="chalk-voice-drawer-pair" data-testid="voice-blur-line">
                    <span class="chalk-voice-drawer-peer">blur</span>{" "}
                    {blurDiag.costMs}ms/frame
                    {" · "}
                    {blurDiag.every === 1
                      ? "every frame"
                      : `every ${blurDiag.every} frames`}
                    {blurDiag.gaveUp && " · gave up (too slow)"}
                    {blurDiag.fast && " · simple mask (slow phone)"}
                  </div>
                )}
                {peerDiags.length === 0 && (
                  <div class="chalk-voice-note">no live peer connections</div>
                )}
                {peerDiags.map((p) => (
                  <div class="chalk-voice-drawer-pair" key={p.key}>
                    <span class="chalk-voice-drawer-peer">
                      {handleFor(p.key.split(":")[0])}
                    </span>{" "}
                    {p.connectionState}/{p.iceConnectionState}
                    {p.pair && (
                      <>
                        {" · "}
                        {p.pair.localType}
                        {p.pair.localAddr ? `(${p.pair.localAddr})` : ""} ⇄ {p.pair.remoteType}
                        {p.pair.remoteAddr ? `(${p.pair.remoteAddr})` : ""}
                        {" · "}
                        {p.pair.protocol}
                        {p.pair.rttMs !== undefined && ` · rtt ${p.pair.rttMs}ms`}
                        {p.pair.availableOutgoingKbps !== undefined &&
                          ` · out≈${p.pair.availableOutgoingKbps}kbps`}
                        {p.pair.bytesSent !== undefined && p.pair.bytesReceived !== undefined && (
                          <>
                            {" · "}↑{Math.round(p.pair.bytesSent / 1024)}KiB ↓
                            {Math.round(p.pair.bytesReceived / 1024)}KiB
                          </>
                        )}
                      </>
                    )}
                    {p.media?.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </div>
                ))}
              </div>
              <div class="chalk-voice-drawer-events" data-testid="voice-debug-events">
                {diagEvents.length === 0 && (
                  <div class="chalk-voice-note">no events yet</div>
                )}
                {diagEvents
                  .slice()
                  .reverse()
                  .map((e) => (
                    <div class="chalk-voice-drawer-event" key={e.t + e.msg}>
                      <span class="chalk-voice-drawer-time">
                        {new Date(e.t).toTimeString().slice(0, 8)}
                      </span>{" "}
                      {e.msg}
                    </div>
                  ))}
              </div>
              <div class="chalk-voice-drawer-hint">
                the path filters apply at once; the ice policy applies to peers that
                connect after it — rejoin to change it for a room you are already in.
                deep inspection: open <code>chrome://webrtc-internals</code> (or{" "}
                <code>brave://webrtc-internals</code>) in a new tab
              </div>
            </div>
          )}
        </>
      )}

      {error && (
        <div class="chalk-voice-error" data-testid="voice-error">
          {describeJoinError(error)}
        </div>
      )}

      {expanded && (
        <ExpandedTile
          tile={expanded}
          label={handleFor(expanded.userID) + (expanded.isScreen ? " — screen" : "")}
          onClose={() => setExpandedKey(null)}
        />
      )}

      {/* 133-12: in the lobby the caption sits below the panel, directly
          above the feed. In a call it sits in the bar. */}
      {!hereInCall && scratchCaption}
    </div>
  );

  // StagePeer stays inside the component body so it can use handleFor
  // without prop-drilling. NO AudioSink here (VoiceSinks owns audio).
}


// A stage tile is a call rail tile (133-8).
// 133-12: the least height, in pixels, that the scratchpad keeps when it has
// text. The scratchpad min-height in the CSS can be larger.
const MEDIA_FEED_FLOOR_PX = 84;
// 133-12: the least height, in pixels, that the camera grid gets.
const MEDIA_MIN_PX = 120;
// 133-12: the least height, in pixels, that the scratchpad keeps while it is
// empty, so that its explanation stays whole.
const MEDIA_EMPTY_FLOOR_PX = 160;
// 133-12: the margin, in pixels, that the measured height gives up, so that
// rounding and the 2px tolerance cannot clip the last card. A smaller grid
// gives the scratchpad the same height, so the next measurement is equal.
const MEDIA_SAFETY_PX = 8;

type StageTile = RailTile;

function StagePeer({
  tile,
  label,
  big,
  grid,
  card,
  compact,
  rttMs,
  onClick,
  onPopOut,
  poppedOut,
  snap,
  channel,
  selfUserID,
  avatars, // 112-4
  attachmentController,
}: {
  tile: StageTile;
  label: string;
  big?: boolean;
  /** 66-5: last measured round trip to this peer, when the overlay is on. */
  rttMs?: number;
  /** 63-1: equal-size grid tile (group calls); clicking pins to spotlight. */
  grid?: boolean;
  /** 133-9: compact card for a person with no live video. It shows the avatar
   * and the label, has no video surface, and does not pin on click. The volume
   * slider shows on a card, because no tile is big in a call of cards. */
  card?: boolean;
  /** 133-11: short control labels on a grid tile. The mixed grid sets it when
   * three or more cameras are on, because the tiles are small and the long
   * labels squeezed the name to one letter. */
  compact?: boolean;
  onClick?: () => void;
  /** 45-5: show this stream in a window of its own (expanded in-app when no
   * window can be had). Absent on tiles with no stream to show. */
  onPopOut?: () => void;
  /** This tile already has a window open; the button puts it back. */
  poppedOut?: boolean;
  snap: VoiceSessionSnap;
  channel: ChannelSummary;
  selfUserID: string;
  /** 112-4: this channel's pictures, by user. */
  avatars?: Record<string, string>;
  attachmentController?: AttachmentController;
}) {
  // 96-3: a screen tile now has prefs of its own (the share's program audio),
  // so it reads the same row -- just the other pair of fields.
  const pref = tile.isSelf ? undefined : snap.peerAudio[tile.userID];
  const screenMuted = !!pref?.screenMuted;
  const screenVolume = pref?.screenVolume ?? 1;
  const shownLabel = tile.isScreen ? `${label} — screen` : label;
  // 112-4: a screen share is not a person, so it keeps the initial.
  const avatarID = tile.isScreen ? null : (avatars?.[tile.userID] ?? null);
  // 63-2: green dot = sound arriving from this tile right now. Camera tiles
  // only (a share's audio, when any, belongs to the person's camera tile);
  // self runs off the transmit gate -- the honest "what others hear".
  const audible = !tile.isScreen && (tile.isSelf ? snap.micOpen && !snap.muted : !!snap.speaking[tile.key]);
  return (
    <div
      class={
        "chalk-voice-peer" +
        (card
          ? " chalk-voice-peer--card"
          : big
          ? " chalk-voice-peer--big"
          : grid
            ? " chalk-voice-peer--grid"
            : " chalk-voice-peer--strip") +
        (tile.isSelf ? " chalk-voice-peer--self" : "") +
        (poppedOut ? " chalk-voice-peer--out" : "")
      }
      data-testid={big ? "voice-tile-big" : "voice-tile"}
      data-peer={tile.key}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={big || card ? shownLabel : `${shownLabel} — click to focus`}
    >
      {/* 47-11: a tile showing in its own window rests here. The <video> is
          unmounted, not overlaid: the point is to stop painting the same
          frames twice, and the remount flicker on the way back is the cost
          of a deliberate close, not of a camera blinking. */}
      {tile.stream && !poppedOut && !card ? (
        <>
          <VideoSurface stream={tile.stream} mirrored={tile.isSelf && !tile.isScreen} />
          {!tile.hasLiveVideo && (
            <div class="chalk-voice-avatar chalk-voice-avatar--overlay" aria-hidden="true">
              {avatarID ? (
                <Avatar
                  channelID={channel.id}
                  attachmentID={avatarID}
                  controller={attachmentController ?? null}
                  size="tile"
                  userID={tile.userID} // 115-6
                  live // 115-7: in the call is online by definition
                />
              ) : (
                (label === "you" ? handleForSelfInitial(channel, selfUserID) : label)
                  .slice(0, 1)
                  .toUpperCase()
              )}
            </div>
          )}
        </>
      ) : (
        <div class="chalk-voice-avatar" aria-hidden="true">
          {avatarID ? (
            <Avatar
              channelID={channel.id}
              attachmentID={avatarID}
              controller={attachmentController ?? null}
              size="tile"
              userID={tile.userID} // 115-6
              live // 115-7: in the call is online by definition
            />
          ) : (
            (label === "you" ? handleForSelfInitial(channel, selfUserID) : label)
              .slice(0, 1)
              .toUpperCase()
          )}
        </div>
      )}
      {poppedOut && (
        <span class="chalk-voice-peer-out" data-testid="voice-tile-out" title={`${shownLabel} is showing in its own window`}>
          ⧉ popped out
        </span>
      )}
      {audible && (
        <span
          class="chalk-voice-speak-dot"
          data-testid="voice-speaking"
          title={tile.isSelf ? "your mic is live" : "receiving audio"}
        />
      )}
      {/* 66-5: the round trip to this person, opposite the speaking dot. Self
          has no round trip to itself, and a screen tile shares its owner's
          connection -- the number belongs on the camera tile, once. */}
      {rttMs !== undefined && !tile.isSelf && (
        <span
          class={"chalk-voice-rtt" + rttSeverityClass(rttMs)}
          data-testid="voice-tile-rtt"
          title={`round trip to ${label}: ${rttMs} ms${
            rttMs >= RTT_BAD_MS
              ? " — high enough to talk over each other"
              : rttMs >= RTT_WARN_MS
                ? " — noticeable"
                : ""
          }`}
        >
          {rttMs} ms
        </span>
      )}
      <div class="chalk-voice-peer-label">
        <span class="chalk-voice-peer-name">{shownLabel}</span>
        {onPopOut && (
          <button
            class={"chalk-voice-popout" + (poppedOut ? " chalk-voice-popout--on" : "")}
            type="button"
            onClick={(e) => {
              e.stopPropagation(); // must not unpin the tile it pops out
              onPopOut();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            title={
              poppedOut
                ? `close the ${shownLabel} window`
                : `watch ${shownLabel} in a window of its own`
            }
            data-testid="voice-tile-popout"
            aria-pressed={poppedOut ? "true" : "false"}
          >
            {/* The strip tile is 148px wide -- the glyph alone there, the
                word on the big and grid tiles where there is room for it.
                A compact tile is small too, so it gets the glyph alone. */}
            {(big || grid) && !compact ? (poppedOut ? "⧉ close" : "⧉ popout") : "⧉"}
          </button>
        )}
        {/* 109-1, 133-10: the deafened icon stands in place of the muted icon,
            not beside it. A deafened peer is always muted too, so two icons
            would repeat one fact. The deafened icon is the stronger claim and
            the tooltip gives the rest. The flags are the shared VoiceBadges
            icons. The local "M" stays a letter in a box, so you can tell it
            from what a person did themselves. */}
        {tile.part?.deafened ? (
          <span
            class="chalk-voice-peer-flag chalk-voice-peer-flag--deaf"
            title="deafened — they cannot hear the room, and are muted with it"
          >
            <DeafIcon />
          </span>
        ) : (
          tile.part?.muted && (
            <span class="chalk-voice-peer-flag" title="muted">
              <MicOffIcon />
            </span>
          )
        )}
        {tile.part?.videoOn && <span class="chalk-voice-peer-flag" title="camera on"><CamIcon /></span>}
        {tile.part?.screenOn && (
          <span class="chalk-voice-peer-flag" title="sharing screen"><ScreenIcon /></span>
        )}
        {!tile.isSelf && (tile.isScreen ? screenMuted : pref?.muted) && (
          <span
            class="chalk-voice-peer-flag chalk-voice-peer-flag--local"
            title={
              tile.isScreen
                ? "their share's sound is muted by you (local — they don't know)"
                : "muted by you (local — they don't know)"
            }
          >
            M
          </span>
        )}
        {!tile.isSelf && tile.connState && tile.connState !== "connected" && (
          <span class="chalk-voice-peer-conn">{tile.connState}…</span>
        )}
        {/* A1/A4 local audio controls (remote peers only). The volume
            slider needs width, so it lives on the BIG tile and on a card
            (133-9) -- pin a peer to adjust it; the strip carries just the
            mute toggle.
            stopPropagation: these must not re-pin/unpin the tile. */}
        {!tile.isSelf && tile.isScreen && (
          <span
            class="chalk-voice-peer-audio"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <button
              class={
                "chalk-voice-localmute" +
                (snap.screenHidden[tile.userID + ":" + tile.deviceID]
                  ? " chalk-voice-localmute--on"
                  : "")
              }
              type="button"
              onClick={() =>
                voiceSession.toggleScreenHidden(tile.userID + ":" + tile.deviceID)
              }
              title={
                snap.screenHidden[tile.userID + ":" + tile.deviceID]
                  ? `show ${label}'s screen again`
                  : `hide ${label}'s screen for me — they keep sharing to everyone else`
              }
              data-testid="voice-screen-hide"
            >
              {/* 66-4: the words got legible, so the 148px strip tile can no
                  longer carry "hide for me" beside a name. Same split the
                  popout button makes: the phrase where there is room, the
                  verb alone where there isn't -- the title says the rest. A
                  compact tile counts as one with no room. */}
              {snap.screenHidden[tile.userID + ":" + tile.deviceID]
                ? (big || grid) && !compact
                  ? "show for me"
                  : "show"
                : (big || grid) && !compact
                  ? "hide for me"
                  : "hide"}
            </button>
            {/* 96-3: the share's own sound. Turning a game down to hear the
                person over it used to be impossible -- one slider drove both
                -- and that is the thing everyone tries first. Same placement
                rule as the camera tile: the slider needs width, so it rides
                the big tile and the card (133-9) only. */}
            {tile.hasAudio && (
              <>
                {(big || card) && !screenMuted && (
                  <input
                    class={
                      "chalk-voice-volume" + (screenVolume > 1 ? " chalk-voice-volume--boost" : "")
                    }
                    type="range"
                    min="0"
                    max={MAX_PEER_VOLUME * 100}
                    step="5"
                    value={Math.round(screenVolume * 100)}
                    onInput={(e) =>
                      voiceSession.setPeerScreenVolume(
                        tile.userID,
                        Number((e.target as HTMLInputElement).value) / 100,
                      )
                    }
                    title={`${label}'s share volume: ${Math.round(
                      screenVolume * 100,
                    )}% (only for you — their voice is separate)`}
                    aria-label={`${label} screen share volume`}
                    data-testid="voice-screen-volume"
                  />
                )}
                <button
                  class={
                    "chalk-voice-localmute" + (screenMuted ? " chalk-voice-localmute--on" : "")
                  }
                  type="button"
                  onClick={() => voiceSession.setPeerScreenLocalMute(tile.userID, !screenMuted)}
                  title={
                    screenMuted
                      ? `unmute ${label}'s share (their voice was never muted with it)`
                      : `mute the sound from ${label}'s share for me — you still hear them talk`
                  }
                  data-testid="voice-screen-mute"
                >
                  {screenMuted
                    ? (big || grid) && !compact
                      ? "unmute sound"
                      : "unmute"
                    : (big || grid) && !compact
                      ? "mute sound"
                      : "mute"}
                </button>
              </>
            )}
          </span>
        )}
        {!tile.isSelf && !tile.isScreen && (
          <span
            class="chalk-voice-peer-audio"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {/* 119-1: up to 200%. Over 100 the VoiceSinks sink adds gain; the
                thumb changes colour there so a boost reads as a boost. */}
            {(big || card) && !pref?.muted && (
              <input
                class={
                  "chalk-voice-volume" +
                  ((pref?.volume ?? 1) > 1 ? " chalk-voice-volume--boost" : "")
                }
                type="range"
                min="0"
                max={MAX_PEER_VOLUME * 100}
                step="5"
                value={Math.round((pref?.volume ?? 1) * 100)}
                onInput={(e) =>
                  voiceSession.setPeerVolume(
                    tile.userID,
                    Number((e.target as HTMLInputElement).value) / 100,
                  )
                }
                title={`${label} volume: ${Math.round((pref?.volume ?? 1) * 100)}% (only for you)`}
                aria-label={`${label} playback volume`}
                data-testid="voice-peer-volume"
              />
            )}
            <button
              class={
                "chalk-voice-localmute" + (pref?.muted ? " chalk-voice-localmute--on" : "")
              }
              type="button"
              onClick={() => voiceSession.setPeerLocalMute(tile.userID, !pref?.muted)}
              title={
                pref?.muted
                  ? `unmute ${label} (was muted only for you)`
                  : `mute ${label} for me — they keep talking to everyone else`
              }
              data-testid="voice-peer-localmute"
            >
              {pref?.muted
                ? (big || grid) && !compact
                  ? "unmute for me"
                  : "unmute"
                : (big || grid) && !compact
                  ? "mute for me"
                  : "mute"}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}


/**
 * ExpandedTile (45-5): one stream filling the app, for the engines that have
 * no document Picture-in-Picture (Firefox, Safari) and for a browser that
 * refused to open one. Backdrop click and Escape close it; the fullscreen
 * button hands the same element to the Fullscreen API, which all three
 * engines do have.
 *
 * Muted, like every other video surface here: VoiceSinks owns audio output.
 */
function ExpandedTile({
  tile,
  label,
  onClose,
}: {
  tile: StageTile;
  label: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const toggleFullscreen = () => {
    const el = ref.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    // Safari still wants the prefixed call.
    const anyEl = el as HTMLDivElement & { webkitRequestFullscreen?: () => void };
    if (el.requestFullscreen) void el.requestFullscreen();
    else anyEl.webkitRequestFullscreen?.();
  };
  return (
    <div
      ref={ref}
      class="chalk-voice-expanded"
      data-testid="voice-expanded"
      role="dialog"
      aria-label={label}
      onClick={onClose}
    >
      <div class="chalk-voice-expanded-stage" onClick={(e) => e.stopPropagation()}>
        {tile.stream ? (
          <VideoSurface stream={tile.stream} mirrored={tile.isSelf && !tile.isScreen} />
        ) : (
          <div class="chalk-voice-avatar" aria-hidden="true">
            {label.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div class="chalk-voice-expanded-bar">
          <span class="chalk-voice-expanded-name">{label}</span>
          <span class="chalk-voice-bar-spacer" />
          <button
            class="chalk-btn chalk-voice-ctl"
            onClick={toggleFullscreen}
            data-testid="voice-expanded-fullscreen"
          >
            fullscreen
          </button>
          <button
            class="chalk-btn chalk-voice-ctl"
            onClick={onClose}
            data-testid="voice-expanded-close"
            title="close (esc)"
          >
            close
          </button>
        </div>
      </div>
    </div>
  );
}

function handleForSelfInitial(channel: ChannelSummary, selfUserID: string): string {
  const m = (channel.members ?? []).find((x) => x.userID === selfUserID);
  return m?.handle || "y";
}

function VideoSurface({ stream, mirrored }: { stream: MediaStream; mirrored?: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  // ALWAYS muted: remote audio flows exclusively through the VoiceSinks sinks
  // (one output path), and self-video must never loop back the mic.
  return (
    <>
      <video
        ref={ref}
        class={"chalk-voice-video" + (mirrored ? " chalk-voice-video-mirrored" : "")}
        autoPlay
        playsInline
        muted
      />
      {/* 129-6: the season's frame over the playback. theme.css shows it only
          while <html> has data-season-night. The tiles, the spotlight tile,
          and the expanded stage are positioned, so inset: 0 is the box of
          the video. */}
      <span class="chalk-voice-night" data-testid="voice-night-frame" aria-hidden="true" />
    </>
  );
}

