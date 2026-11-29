// 140-5a: the native call screen of the iOS app, as data.
//
// callViewModel turns the state of a call into a complete description of the
// screen. The app draws the description and decides nothing. The layout rules
// are the ones of the web call view (phone-call.ts). The Swift side is
// ios/chalk/Call/CallViewModel.swift.

import { callLayout, cardColumns, stageGrid } from "./phone-call";
import type { NativeVideo } from "./call";
import type { RailTile } from "./rail-tiles";
import type { AudioRoute } from "./native-bridge";
import type { TransmitMode } from "./vad";

/** The version of the description. The app refuses another version. */
export const CALL_VIEW_VERSION = 1;

/** The mark on a tile. */
export type CallBadge = "" | "muted" | "deafened" | "screen";

/** One person or one screen share on the screen. */
export interface CallViewTile {
  key: string;
  name: string;
  letter: string;
  /** The id of the picture, or "" for the letter. */
  face: string;
  badge: CallBadge;
  speaking: boolean;
  self: boolean;
  video: boolean;
  /** 140-5b: the reference of the video in the native engine, or "" for none. */
  source: string;
  /** 140-5c: the own front camera is shown as in a mirror. */
  mirror: boolean;
}

/** The id of a button of the foot row. */
export type CallControlID = "mute" | "deafen" | "speaker" | "camera" | "leave";

/** One button of the foot row. */
export interface CallViewControl {
  id: CallControlID;
  label: string;
  look: "normal" | "on" | "off" | "leave";
  pressed: boolean;
}

/** The complete description of the screen. The app refuses a description above 64 KiB. */
export interface CallViewModel {
  v: number;
  room: string;
  title: string;
  /** Unix milliseconds, or 0 outside the call. The app counts the time itself. */
  joinedAt: number;
  mode: "lobby" | "audio" | "video";
  columns: number;
  rows: number;
  stage: CallViewTile[];
  strip: CallViewTile[];
  corner: CallViewTile | null;
  lobby: { people: string; join: string; canJoin: boolean; notes: string[] };
  error: string;
  chatUnread: boolean;
  canFlip: boolean;
  controls: CallViewControl[];
  person: { key: string; title: string; volume: number; muted: boolean; large: string } | null;
  /** 140-5d: all tiles in their order, and the key of the one to show large, or "". The app arranges them. */
  tiles: CallViewTile[];
  focus: string;
  /** 140-4: the hold button of push to talk or push to mute, or "". */
  talk: "" | "ptt" | "ptm";
  theme: CallTheme;
}

/** The colors as #rrggbb, and the kind of the font. */
export interface CallTheme {
  bg: string;
  elev: string;
  fg: string;
  dim: string;
  bright: string;
  deco: string;
  border: string;
  accent: string;
  warn: string;
  error: string;
  unread: string;
  font: "mono" | "sans" | "serif";
  scale: number;
  dark: boolean;
}

/** The state of the page that callViewModel reads. */
export interface CallViewInput {
  room: string;
  title: string;
  phase: "idle" | "joining" | "in-call";
  /** The room of the session, which can be another one. */
  sessionRoom: string | null;
  sessionName: string;
  joinedAt: number | null;
  tiles: NativeTile[];
  focusKey: string | null;
  personKey: string | null;
  nameOf: (userID: string) => string;
  faces: Record<string, string>;
  roster: { userID: string; deviceID: string }[];
  speaking: Record<string, boolean>;
  micOpen: boolean;
  muted: boolean;
  deafened: boolean;
  camOn: boolean;
  /** The engine can send a camera. */
  canCamera: boolean;
  /** 140-4: the transmit mode, or "" for an engine without a gate. */
  micMode: TransmitMode | "";
  audioRoute: AudioRoute | null;
  routeLabel: (r: AudioRoute) => string;
  keyReady: boolean;
  error: string;
  chatUnread: boolean;
  audioFor: (userID: string) => { volume: number; muted: boolean; screenVolume?: number; screenMuted?: boolean };
  theme: CallTheme;
}

/** The reference of the own camera in the native engine. */
export const OWN_CAMERA = "self";

/** A tile with the reference of its video in the native engine. */
export interface NativeTile extends RailTile {
  source?: string;
  mirror?: boolean;
}

/**
 * withNativeVideo adds the videos of the native engine to the tiles of a call.
 * Only the native call screen uses the result. Web surfaces show no video of a
 * native call, because they can draw only a MediaStream. A hidden screen share
 * gets no tile.
 */
export function withNativeVideo(
  tiles: RailTile[],
  session: Record<string, { native?: NativeVideo }>,
  screenHidden: Record<string, boolean>,
  own: { on: boolean; mirror: boolean },
): NativeTile[] {
  const out: NativeTile[] = [];
  const screens: NativeTile[] = [];
  for (const t of tiles) {
    if (t.isSelf && !t.isScreen && own.on) {
      out.push({ ...t, source: OWN_CAMERA, mirror: own.mirror, hasLiveVideo: true });
      continue;
    }
    const v = t.isSelf || t.isScreen ? undefined : session[t.key]?.native;
    const source = v?.camera ?? "";
    out.push(source ? { ...t, source, hasLiveVideo: true } : t);
    if (v?.screen && !screenHidden[t.key]) {
      screens.push({ ...t, key: `${t.key}:screen`, isScreen: true, hasLiveVideo: true, connState: null, part: undefined, source: v.screen });
    }
  }
  return [...out, ...screens];
}

/**
 * focusOf returns the key of the tile to show large, or "". choice is what the
 * user chose: null for no choice, "" for everybody. Without a choice, the first
 * screen share of another person is large.
 */
export function focusOf(tiles: RailTile[], choice: string | null): string {
  if (choice === "") return "";
  if (choice !== null && tiles.some((t) => t.key === choice && !t.isSelf)) return choice;
  return tiles.find((t) => t.isScreen && !t.isSelf && t.hasLiveVideo)?.key ?? "";
}

/** callViewModel returns the description of the screen. */
export function callViewModel(i: CallViewInput): CallViewModel {
  const here = i.sessionRoom === i.room;
  const inCall = i.phase === "in-call" && here;
  const joining = i.phase === "joining" && here;
  const elsewhere = i.phase !== "idle" && !here;
  const tileName = (t: NativeTile) => (t.isScreen ? `${i.nameOf(t.userID)}'s screen` : i.nameOf(t.userID));
  const tile = (t: NativeTile): CallViewTile => ({
    key: t.key,
    name: tileName(t),
    letter: tileName(t).slice(0, 1).toUpperCase(),
    face: t.isScreen ? "" : (i.faces[t.userID] ?? ""),
    badge: t.isScreen ? "screen" : t.part?.deafened ? "deafened" : t.part?.muted ? "muted" : "",
    speaking: !t.isScreen && (t.isSelf ? i.micOpen && !i.muted : !!i.speaking[t.key]),
    self: t.isSelf,
    video: t.hasLiveVideo,
    source: t.source ?? "",
    mirror: !!t.mirror,
  });
  const focus = inCall ? focusOf(i.tiles, i.focusKey) : "";
  const layout = callLayout(inCall ? i.tiles : [], focus || null);
  const n = layout.stage.length;
  const grid = layout.mode === "video" ? stageGrid(n) : { cols: cardColumns(n), rows: 0 };

  // Before the join, the same list shows who is in the room.
  const waiting: CallViewTile[] = inCall
    ? []
    : i.roster.slice(0, 8).map((r) => ({
        key: `${r.userID}:${r.deviceID}`,
        name: i.nameOf(r.userID),
        letter: i.nameOf(r.userID).slice(0, 1).toUpperCase(),
        face: i.faces[r.userID] ?? "",
        badge: "",
        speaking: false,
        self: false,
        video: false,
        source: "",
        mirror: false,
      }));
  const notes: string[] = [];
  if (elsewhere) notes.push(`you are in ${i.sessionName || "another room"}. join moves you here.`);
  if (!i.keyReady) notes.push("waiting for the room key…");

  const controls: CallViewControl[] = [];
  if (inCall) {
    // 140-4: with two people there is no own tile, so the button shows that the gate is open.
    const heard = i.micMode === "vad" && i.micOpen;
    controls.push({ id: "mute", label: i.muted ? "muted" : "mute", look: i.muted ? "off" : heard ? "on" : "normal", pressed: i.muted });
    controls.push({ id: "deafen", label: i.deafened ? "deafened" : "deafen", look: i.deafened ? "off" : "normal", pressed: i.deafened });
    if (i.audioRoute !== null) {
      const on = i.audioRoute === "speaker";
      controls.push({ id: "speaker", label: i.routeLabel(i.audioRoute), look: on ? "on" : "normal", pressed: on });
    }
    if (i.canCamera) controls.push({ id: "camera", label: "camera", look: i.camOn ? "on" : "normal", pressed: i.camOn });
    controls.push({ id: "leave", label: "leave", look: "leave", pressed: false });
  }

  const who = inCall && i.personKey ? i.tiles.find((t) => t.key === i.personKey && !t.isSelf) : undefined;
  const audio = who ? i.audioFor(who.userID) : null;
  return {
    v: CALL_VIEW_VERSION,
    room: i.room,
    title: i.title,
    joinedAt: inCall ? (i.joinedAt ?? 0) : 0,
    mode: inCall ? layout.mode : "lobby",
    columns: grid.cols,
    rows: grid.rows,
    stage: inCall ? (layout.stage as NativeTile[]).map(tile) : waiting,
    strip: (layout.strip as NativeTile[]).map(tile),
    corner: layout.corner ? tile(layout.corner) : null,
    lobby: {
      people: i.roster.length === 0 ? "nobody is here yet" : i.roster.length === 1 ? "1 person is here" : `${i.roster.length} people are here`,
      join: joining ? "joining…" : "join",
      canJoin: !inCall && !joining && i.keyReady,
      notes: inCall ? [] : notes,
    },
    error: i.error,
    chatUnread: i.chatUnread,
    canFlip: inCall && i.canCamera && i.camOn,
    controls,
    person:
      who && audio
        ? {
            key: who.key,
            title: tileName(who),
            volume: (who.isScreen ? audio.screenVolume : audio.volume) ?? 1,
            muted: !!(who.isScreen ? audio.screenMuted : audio.muted),
            large: i.tiles.length < 3 ? "" : focus === who.key ? "show everybody" : "show large",
          }
        : null,
    // Your own screen share is not shown back to you.
    tiles: inCall ? i.tiles.filter((t) => !(t.isSelf && t.isScreen)).map(tile) : [],
    focus,
    talk: inCall && (i.micMode === "ptt" || i.micMode === "ptm") ? i.micMode : "",
    theme: i.theme,
  };
}
