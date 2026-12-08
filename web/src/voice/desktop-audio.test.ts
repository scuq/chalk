// 151-4b: the Windows default sound devices from the native shell.

import test from "node:test";
import assert from "node:assert/strict";

import {
  desktopAudioPresent,
  followedRole,
  markedLabel,
  micRoleMoved,
  roleMarks,
  windowsDefaultHint,
  toAudioState,
  watchDesktopAudio,
  type DesktopAudioState,
} from "./desktop-audio";

const state = (captureDefault: string | null, captureComms: string | null = null): DesktopAudioState => ({
  capture: { default: captureDefault, communications: captureComms },
  render: { default: "Speakers", communications: "Headset" },
});

class FakeBridge {
  subscribers = new Set<(s: unknown) => void>();
  reply: unknown = state("Mic A");
  async get(): Promise<unknown> {
    return this.reply;
  }
  subscribe(cb: (s: unknown) => void): () => void {
    this.subscribers.add(cb);
    return () => this.subscribers.delete(cb);
  }
  push(s: unknown): void {
    for (const cb of this.subscribers) cb(s);
  }
}

const g = globalThis as unknown as { window?: unknown };
function withBridge(audio: unknown): void {
  g.window = { chalkDesktop: { shell: "chalk-windows/test", audio } };
}

test("presence needs a get and a subscribe function", () => {
  withBridge(new FakeBridge());
  assert.equal(desktopAudioPresent(), true);
  withBridge({ get: 1, subscribe: () => () => {} });
  assert.equal(desktopAudioPresent(), false);
  g.window = { chalkDesktop: { shell: "chalk-macos/1" } };
  assert.equal(desktopAudioPresent(), false);
  delete g.window;
  assert.equal(desktopAudioPresent(), false);
});

test("toAudioState is total", () => {
  assert.equal(toAudioState(null), null);
  assert.equal(toAudioState("x"), null);
  assert.deepEqual(toAudioState({}), {
    capture: { default: null, communications: null },
    render: { default: null, communications: null },
  });
  assert.deepEqual(toAudioState({ capture: { default: "Mic", communications: 7 }, render: { default: "" } }), {
    capture: { default: "Mic", communications: null },
    render: { default: null, communications: null },
  });
});

test("the system default and Chromium's default entry follow the default role", () => {
  assert.equal(followedRole(""), "default");
  assert.equal(followedRole("default"), "default");
  assert.equal(followedRole("communications"), "communications");
  assert.equal(followedRole("a1b2c3"), null);
});

test("a moved default counts only for a mic that follows it", () => {
  assert.equal(micRoleMoved(state("Mic A"), state("Mic B"), ""), true);
  assert.equal(micRoleMoved(state("Mic A"), state("Mic B"), "default"), true);
  assert.equal(micRoleMoved(state("Mic A"), state("Mic A"), ""), false);
  assert.equal(micRoleMoved(state("Mic A"), state("Mic B"), "a1b2c3"), false);
  assert.equal(micRoleMoved(state("Mic A", "Head"), state("Mic B", "Head"), "communications"), false);
  assert.equal(micRoleMoved(state("Mic A", "Head"), state("Mic A", "Mic A"), "communications"), true);
  assert.equal(micRoleMoved(null, state("Mic B"), ""), false);
});

test("a device is marked with the Windows roles it holds", () => {
  const roles = { default: "Mic A", communications: "Mic A" };
  assert.deepEqual(roleMarks({ deviceId: "x", label: "Mic A" }, roles), ["default", "communications"]);
  assert.deepEqual(roleMarks({ deviceId: "y", label: "Mic B" }, roles), []);
  assert.deepEqual(roleMarks({ deviceId: "default", label: "Mic A" }, roles), []);
  assert.deepEqual(roleMarks({ deviceId: "x", label: "Mic A" }, null), []);
  assert.deepEqual(roleMarks({ deviceId: "x", label: "" }, { default: "", communications: null }), []);
  assert.equal(markedLabel("Mic A", ["default", "communications"]), "Mic A (windows default, communications)");
  assert.equal(markedLabel("Mic A", []), "Mic A");
  assert.equal(windowsDefaultHint({ default: "Mic A", communications: null }), "windows default: Mic A");
  assert.equal(windowsDefaultHint({ default: null, communications: "Mic A" }), null);
  assert.equal(windowsDefaultHint(null), null);
});

test("the watcher reports each push with the state before it", async () => {
  const fake = new FakeBridge();
  withBridge(fake);
  const seen: Array<[DesktopAudioState | null, DesktopAudioState]> = [];
  const stop = watchDesktopAudio((prev, next) => seen.push([prev, next]));
  assert.ok(stop);
  await new Promise((r) => setTimeout(r, 0));
  fake.push(state("Mic B"));
  fake.push("garbage");
  fake.push(state("Mic C"));
  assert.equal(seen.length, 2);
  assert.equal(seen[0][0]?.capture.default, "Mic A");
  assert.equal(seen[0][1].capture.default, "Mic B");
  assert.equal(seen[1][0]?.capture.default, "Mic B");
  stop!();
  fake.push(state("Mic D"));
  assert.equal(seen.length, 2);
  assert.equal(fake.subscribers.size, 0);
  delete g.window;
});

test("a push before the opening reply wins over the reply", async () => {
  const fake = new FakeBridge();
  withBridge(fake);
  const seen: string[] = [];
  const stop = watchDesktopAudio((_, next) => seen.push(next.capture.default ?? ""));
  fake.push(state("Mic B"));
  await new Promise((r) => setTimeout(r, 0));
  fake.push(state("Mic C"));
  assert.deepEqual(seen, ["Mic B", "Mic C"]);
  stop!();
  delete g.window;
});

test("no watcher without a shell", () => {
  delete g.window;
  assert.equal(watchDesktopAudio(() => {}), null);
});
