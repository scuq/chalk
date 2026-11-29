// 140-5a: the native call screen of the iOS app, seen from the page. It draws
// nothing. It sends the description of the screen (voice/call-view.ts) and
// does what the user did there. The same rules as PhoneCallSheet apply.

import { useEffect, useRef, useState } from "preact/hooks";
import { useAvatarURL } from "../avatars/use-avatar";
import type { AttachmentController } from "../attachments/pipeline";
import type { ChannelSummary, VoiceParticipant } from "../state/types";
import { callViewModel, focusOf, withNativeVideo, type CallTheme } from "../voice/call-view";
import { colorHex, fontKind, isDark, listenUIActions, nativeViewHandler, type CallUIAction } from "../voice/native-view";
import { flippedFacing, useDevicePrefs } from "../voice/device-prefs";
import { useMicPrefs } from "../voice/mic-prefs";
import { railTiles } from "../voice/rail-tiles";
import { voiceSession } from "../voice/session";
import { occupantName } from "./Sidebar";
import { describeJoinError } from "./VoiceCallPanel";
import { routeLabel, toggleCamOrEnable } from "./VoiceControls";
import { useVoiceSession } from "./VoiceDock";

/** The values that the call view needs from App. They are the same as the props of PhoneCallSheet. */
interface Props {
  roomID: string;
  room: ChannelSummary | undefined;
  roster: VoiceParticipant[];
  avatars: Record<string, string>;
  attachmentController: AttachmentController | null;
  selfUserID: string;
  selfDeviceID: string;
  keyReady: boolean;
  chatUnread: boolean;
  onJoin: () => void;
  onClose: () => void;
  onOpenChat: () => void;
  onOpenSettings: () => void;
}

// Web layers that lie over the call view. While one is open, or while the
// privacy screen is on, the native screen must not cover it.
const COVER =
  ".chalk-modal-backdrop, .chalk-pinwall, .chalk-attachment-lightbox, .chalk-app--screened, [data-testid='whats-new-backdrop'], [data-testid='avatar-nudge-backdrop']";
// The side of a face picture, in pixels.
const FACE_PX = 180;

// Sends one request to the app. A refusal goes to the console.
const send = (msg: Record<string, unknown>): void => {
  nativeViewHandler()
    ?.postMessage(msg)
    .catch((err) => console.warn("native call view:", err));
};

/** readTheme reads the colors, the font kind, and the text scale of the page theme. */
function readTheme(): CallTheme {
  const root = document.querySelector(".chalk-app") ?? document.documentElement;
  const css = getComputedStyle(root);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const probe = document.createElement("span");
  probe.style.display = "none";
  root.appendChild(probe);
  const color = (name: string, fallback: string): string => {
    probe.style.color = fallback;
    if (css.getPropertyValue(`--chalk-${name}`).trim()) probe.style.color = `var(--chalk-${name})`;
    if (!ctx) return fallback;
    ctx.fillStyle = fallback;
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    return colorHex(ctx.getImageData(0, 0, 1, 1).data);
  };
  const bg = color("bg", "#050805");
  const theme: CallTheme = {
    bg,
    elev: color("bg-elev", "#0a110b"),
    fg: color("fg", "#8cffa8"),
    dim: color("fg-dim", "#74b08a"),
    bright: color("fg-bright", "#24f077"),
    deco: color("fg-deco", "#3c6b52"),
    border: color("border", "#143a25"),
    accent: color("accent", "#24f077"),
    warn: color("warn", "#ffc64d"),
    error: color("error", "#ff5252"),
    unread: color("unread", "#24f077"),
    font: fontKind(css.fontFamily),
    scale: Math.max(0.5, Math.min(2, Number(css.getPropertyValue("--chalk-font-scale")) || 1)),
    dark: isDark(bg),
  };
  probe.remove();
  return theme;
}

/** Face sends one picture to the app, as a small JPEG, one time. */
function Face({ channelID, id, controller, sent }: { channelID: string; id: string; controller: AttachmentController | null; sent: Set<string> }) {
  const url = useAvatarURL(channelID, id, controller);
  useEffect(() => {
    if (!url || sent.has(id)) return;
    sent.add(id);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = FACE_PX;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext("2d")?.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, FACE_PX, FACE_PX);
      send({ op: "face", id, jpeg: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    };
    img.onerror = () => sent.delete(id);
    img.src = url;
  }, [url, id]);
  return null;
}

/** NativeCallView keeps the native call screen of one room in step with the page. */
export function NativeCallView(p: Props) {
  const snap = useVoiceSession();
  const [dev, setDev] = useDevicePrefs();
  const [mic] = useMicPrefs();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [personKey, setPersonKey] = useState<string | null>(null);
  const [covered, setCovered] = useState(() => document.querySelector(COVER) !== null);
  const [theme, setTheme] = useState(readTheme);
  const faces = useRef(new Set<string>());
  const last = useRef("");

  useEffect(() => {
    const look = () => setCovered(document.querySelector(COVER) !== null);
    const layers = new MutationObserver(look);
    layers.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const themes = new MutationObserver(() => setTheme(readTheme()));
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
    look();
    return () => {
      layers.disconnect();
      themes.disconnect();
      send({ op: "hide" });
    };
  }, []);

  const here = snap.channelID === p.roomID;
  const inCall = snap.phase === "in-call" && here;
  const tiles = inCall ? withNativeVideo(railTiles(snap, p.roster, p.selfUserID, p.selfDeviceID), snap.tiles, snap.screenHidden, { on: snap.camOn, mirror: dev.facing !== "environment" }) : [];
  // A new screen share is shown large, also after the choice of everybody.
  const shares = tiles.filter((t) => t.isScreen && !t.isSelf).map((t) => t.key).join(" ");
  useEffect(() => {
    if (shares) setFocusKey(null);
  }, [shares]);
  const model = callViewModel({
    room: p.roomID,
    title: p.room?.name || (here ? snap.channelName : "") || "voice",
    phase: snap.phase,
    sessionRoom: snap.channelID,
    sessionName: snap.channelName,
    joinedAt: snap.joinedAt,
    tiles,
    focusKey,
    personKey,
    nameOf: (userID) => (p.room ? occupantName(p.room, p.selfUserID, userID) : userID.slice(0, 8)),
    faces: p.avatars,
    roster: p.roster,
    speaking: snap.speaking,
    micOpen: snap.micOpen,
    muted: snap.muted,
    deafened: snap.deafened,
    camOn: snap.camOn,
    canCamera: voiceSession.canCamera,
    micMode: voiceSession.canGate ? mic.mode : "",
    audioRoute: snap.audioRoute,
    routeLabel,
    keyReady: p.keyReady,
    error: snap.error ? describeJoinError(snap.error) : "",
    chatUnread: p.chatUnread,
    audioFor: (userID) => voiceSession.peerAudioFor(userID),
    theme,
  });

  const json = JSON.stringify(model);
  useEffect(() => {
    const next = covered ? "" : json;
    if (next === last.current) return;
    last.current = next;
    send(covered ? { op: "hide" } : { op: "show", model: json });
  }, [json, covered]);

  // The listener lives as long as the component, so it reads the newest values.
  const now = useRef<(a: CallUIAction) => void>(() => {});
  now.current = (a) => {
    const person = personKey ? tiles.find((t) => t.key === personKey) : undefined;
    switch (a.action) {
      case "close":
        return p.onClose();
      case "chat":
        return p.onOpenChat();
      case "settings":
        return p.onOpenSettings();
      case "join":
        return p.onJoin();
      case "flip":
        return setDev({ cameraId: "", facing: flippedFacing(dev.facing) });
      case "control":
        if (a.id === "mute") voiceSession.toggleMute();
        else if (a.id === "deafen") voiceSession.toggleDeafen();
        else if (a.id === "speaker") voiceSession.toggleSpeaker();
        else if (a.id === "camera") toggleCamOrEnable();
        else void voiceSession.leave();
        return;
      case "tile":
      case "tile-double": {
        const t = tiles.find((x) => x.key === a.key);
        if (!t || t.isSelf) return;
        if (a.action === "tile-double" && tiles.length > 2) setFocusKey(focusOf(tiles, focusKey) === t.key ? "" : t.key);
        else setPersonKey(t.key);
        return;
      }
      case "person-close":
        return setPersonKey(null);
      case "person-volume":
        if (person?.isScreen) voiceSession.setPeerScreenVolume(person.userID, a.value);
        else if (person) voiceSession.setPeerVolume(person.userID, a.value);
        return;
      case "person-mute":
        if (person?.isScreen) voiceSession.setPeerScreenLocalMute(person.userID, !voiceSession.peerAudioFor(person.userID).screenMuted);
        else if (person) voiceSession.setPeerLocalMute(person.userID, !voiceSession.peerAudioFor(person.userID).muted);
        return;
      case "person-large":
        if (person) setFocusKey(focusOf(tiles, focusKey) === person.key ? "" : person.key);
        return setPersonKey(null);
    }
  };
  useEffect(() => listenUIActions((a) => now.current(a)), []);

  const wanted = [...new Set([...p.roster.map((r) => r.userID), p.selfUserID].map((u) => p.avatars[u]).filter((id): id is string => !!id))];
  return (
    <>
      {wanted.map((id) => (
        <Face key={id} channelID={p.roomID} id={id} controller={p.attachmentController} sent={faces.current} />
      ))}
    </>
  );
}
