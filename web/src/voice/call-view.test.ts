import { test } from "node:test";
import assert from "node:assert/strict";
import { callViewModel, focusOf, withNativeVideo, type CallViewInput } from "./call-view";
import type { RailTile } from "./rail-tiles";

const tile = (key: string, over: Partial<RailTile> = {}): RailTile => ({
  key, userID: key.split(":")[0], deviceID: key.split(":")[1] ?? "d", isSelf: false, stream: null,
  hasLiveVideo: false, isScreen: false, hasAudio: false, connState: null, ...over,
});
const theme = { bg: "#000000", elev: "#111111", fg: "#ffffff", dim: "#aaaaaa", bright: "#ffffff", deco: "#333333", border: "#222222", accent: "#00ff00", warn: "#ffaa00", error: "#ff0000", unread: "#00ff00", font: "mono" as const, scale: 1, dark: true };
const base = (over: Partial<CallViewInput> = {}): CallViewInput => ({
  room: "r", title: "lounge", phase: "in-call", sessionRoom: "r", sessionName: "lounge", joinedAt: 1000,
  tiles: [tile("me:a", { isSelf: true }), tile("bob:b", { part: { muted: true } as RailTile["part"] })],
  focusKey: null, personKey: null, nameOf: (u) => (u === "me" ? "you" : u), faces: { bob: "pic" }, roster: [],
  speaking: {}, micOpen: true, muted: false, deafened: false, camOn: false, canCamera: false, micMode: "", audioRoute: "speaker",
  routeLabel: (r) => (r === "receiver" ? "earpiece" : r), keyReady: true, error: "", chatUnread: false,
  audioFor: () => ({ volume: 0.5, muted: true, screenVolume: 1.5, screenMuted: false }), theme, ...over,
});

test("in the call: tiles, badges, faces, and who speaks", () => {
  const m = callViewModel(base());
  assert.equal(m.mode, "audio");
  assert.equal(m.columns, 1);
  assert.equal(m.joinedAt, 1000);
  assert.deepEqual(m.stage.map((t) => [t.name, t.badge, t.speaking, t.face, t.self]), [["you", "", true, "", true], ["bob", "muted", false, "pic", false]]);
  assert.equal(callViewModel(base({ muted: true })).stage[0].speaking, false);
  assert.equal(callViewModel(base({ speaking: { "bob:b": true } })).stage[1].speaking, true);
  const three = callViewModel(base({ tiles: [tile("a:1"), tile("b:1"), tile("c:1")] }));
  assert.equal(three.columns, 2);
});

test("the controls follow the state, and the camera shows only for an engine that can send one", () => {
  const ids = (o: Partial<CallViewInput>) => callViewModel(base(o)).controls.map((c) => `${c.id}:${c.label}:${c.look}`);
  assert.deepEqual(ids({}), ["mute:mute:normal", "deafen:deafen:normal", "speaker:speaker:on", "leave:leave:leave"]);
  assert.deepEqual(ids({ muted: true, deafened: true, audioRoute: "receiver", canCamera: true, camOn: true }),
    ["mute:muted:off", "deafen:deafened:off", "speaker:earpiece:normal", "camera:camera:on", "leave:leave:leave"]);
  assert.deepEqual(ids({ audioRoute: null }), ["mute:mute:normal", "deafen:deafen:normal", "leave:leave:leave"]);
});

test("the lobby: people, join, another room, and the key", () => {
  const roster = [{ userID: "bob", deviceID: "b" }];
  const idle = callViewModel(base({ phase: "idle", sessionRoom: null, roster }));
  assert.deepEqual([idle.mode, idle.joinedAt, idle.lobby.people, idle.lobby.join, idle.lobby.canJoin, idle.controls.length], ["lobby", 0, "1 person is here", "join", true, 0]);
  assert.deepEqual(idle.stage.map((t) => t.name), ["bob"]);
  const joining = callViewModel(base({ phase: "joining", roster }));
  assert.deepEqual([joining.lobby.join, joining.lobby.canJoin, joining.mode], ["joining…", false, "lobby"]);
  const other = callViewModel(base({ sessionRoom: "x", sessionName: "den", keyReady: false }));
  assert.deepEqual(other.lobby.notes, ["you are in den. join moves you here.", "waiting for the room key…"]);
  assert.equal(other.lobby.canJoin, false);
  assert.equal(other.mode, "lobby");
});

test("with video: stage, strip, corner, and the large tile", () => {
  const tiles = [tile("me:a", { isSelf: true, hasLiveVideo: true }), tile("bob:b", { hasLiveVideo: true }), tile("cat:c", { hasLiveVideo: true }), tile("dan:d")];
  const m = callViewModel(base({ tiles }));
  assert.deepEqual([m.mode, m.columns, m.rows, m.corner?.key], ["video", 1, 2, "me:a"]);
  assert.deepEqual([m.stage.map((t) => t.key), m.strip.map((t) => t.key)], [["bob:b", "cat:c"], ["dan:d"]]);
  const large = callViewModel(base({ tiles, focusKey: "cat:c", personKey: "cat:c" }));
  assert.deepEqual([large.focus, large.tiles.map((t) => t.key)], ["cat:c", ["me:a", "bob:b", "cat:c", "dan:d"]]);
  assert.deepEqual([large.stage.map((t) => t.key), large.person?.large], [["cat:c"], "show everybody"]);
});

test("the person sheet: voice and screen sound are apart, and it never opens for yourself", () => {
  const tiles = [tile("me:a", { isSelf: true }), tile("bob:b"), tile("bob:b:screen", { userID: "bob", isScreen: true, hasLiveVideo: true })];
  const voice = callViewModel(base({ tiles, personKey: "bob:b" })).person;
  assert.deepEqual([voice?.title, voice?.volume, voice?.muted, voice?.large], ["bob", 0.5, true, "show large"]);
  const screen = callViewModel(base({ tiles, personKey: "bob:b:screen" })).person;
  assert.deepEqual([screen?.title, screen?.volume, screen?.muted, screen?.large], ["bob's screen", 1.5, false, "show everybody"]);
  assert.equal(callViewModel(base({ personKey: "bob:b" })).person?.large, "", "two people need no large tile");
  assert.equal(callViewModel(base({ tiles, personKey: "me:a" })).person, null);
  assert.equal(callViewModel(base({ tiles, personKey: "gone:x" })).person, null);
  assert.equal(callViewModel(base({ tiles, personKey: "bob:b", phase: "idle" })).person, null);
});

test("the videos of the native engine become tiles of the call screen only", () => {
  const bob = tile("bob:b", { part: { muted: true } as RailTile["part"] });
  const tiles = [tile("me:a", { isSelf: true }), bob, tile("cat:c")];
  const session = { "me:a": { native: { camera: "x", screen: "y" } }, "bob:b": { native: { camera: "bob:b|1", screen: "bob:b|2" } }, "cat:c": { native: { camera: "", screen: "" } } };
  const out = withNativeVideo(tiles, session, {}, { on: false, mirror: true });
  assert.deepEqual(out.map((t) => [t.key, t.hasLiveVideo, t.source ?? ""]), [["me:a", false, ""], ["bob:b", true, "bob:b|1"], ["cat:c", false, ""], ["bob:b:screen", true, "bob:b|2"]]);
  assert.equal(bob.hasLiveVideo, false);
  assert.equal(withNativeVideo(tiles, session, { "bob:b": true }, { on: false, mirror: true }).length, 3);
  const m = callViewModel(base({ tiles: out, personKey: "bob:b:screen", focusKey: "" }));
  assert.deepEqual([m.mode, m.stage.map((t) => [t.name, t.source, t.badge])], ["video", [["bob", "bob:b|1", "muted"], ["bob's screen", "bob:b|2", "screen"]]]);
  assert.equal(m.person?.volume, 1.5);
});

test("the own camera goes into the corner, or onto the own card, and can be flipped", () => {
  const tiles = [tile("me:a", { isSelf: true }), tile("bob:b")];
  const own = { on: true, mirror: true };
  const alone = callViewModel(base({ tiles: withNativeVideo(tiles, {}, {}, own), canCamera: true, camOn: true }));
  assert.deepEqual([alone.mode, alone.corner, alone.stage[0].source, alone.stage[0].mirror, alone.canFlip], ["audio", null, "self", true, true]);
  const both = callViewModel(base({ tiles: withNativeVideo(tiles, { "bob:b": { native: { camera: "bob:b|1", screen: "" } } }, {}, { on: true, mirror: false }) }));
  assert.deepEqual([both.mode, both.corner?.source, both.corner?.mirror, both.stage.map((t) => t.key)], ["video", "self", false, ["bob:b"]]);
  assert.equal(callViewModel(base({ canCamera: true, camOn: false })).canFlip, false);
  assert.equal(callViewModel(base({ canCamera: false, camOn: true })).canFlip, false);
});

test("a screen share is large until the user chooses", () => {
  const tiles = [tile("me:a", { isSelf: true }), tile("bob:b"), tile("me:a:screen", { isSelf: true, isScreen: true, hasLiveVideo: true }), tile("bob:b:screen", { isScreen: true, hasLiveVideo: true })];
  assert.deepEqual([focusOf(tiles, null), focusOf(tiles, ""), focusOf(tiles, "bob:b"), focusOf(tiles, "gone:x"), focusOf(tiles, "me:a")], ["bob:b:screen", "", "bob:b", "bob:b:screen", "bob:b:screen"]);
  assert.equal(focusOf(tiles.slice(0, 3), null), "");
  const m = callViewModel(base({ tiles, personKey: "bob:b:screen" }));
  assert.deepEqual([m.focus, m.person?.large, m.tiles.map((t) => t.key)], ["bob:b:screen", "show everybody", ["me:a", "bob:b", "bob:b:screen"]]);
  assert.deepEqual([callViewModel(base({ tiles, phase: "idle" })).focus, callViewModel(base({ tiles, phase: "idle" })).tiles], ["", []]);
});

test("the hold button is for push to talk and push to mute in a call only", () => {
  const talk = (o: Partial<CallViewInput>) => callViewModel(base(o)).talk;
  assert.deepEqual([talk({ micMode: "ptt" }), talk({ micMode: "ptm" })], ["ptt", "ptm"]);
  assert.deepEqual([talk({ micMode: "vad" }), talk({ micMode: "continuous" }), talk({ micMode: "" })], ["", "", ""]);
  assert.equal(talk({ micMode: "ptt", phase: "idle", sessionRoom: null }), "");
});

test("the mute button lights while the voice gate is open", () => {
  const look = (o: Partial<CallViewInput>) => callViewModel(base(o)).controls.find((c) => c.id === "mute")?.look;
  assert.equal(look({ micMode: "vad", micOpen: true }), "on");
  assert.equal(look({ micMode: "vad", micOpen: false }), "normal");
  assert.equal(look({ micMode: "vad", micOpen: true, muted: true }), "off");
  assert.equal(look({ micMode: "continuous", micOpen: true }), "normal");
});
