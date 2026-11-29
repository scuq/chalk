// The decision between native calls and web calls. A wrong answer is a call
// that cannot start, or a call without pictures.

import { test } from "node:test";
import assert from "node:assert/strict";
import { askApp } from "./native-support.ts";

const app = (reply: unknown) => ({ postMessage: async () => reply });
const view = app(true);

test("an app with the same versions gets native calls", async () => {
  assert.deepEqual(await askApp(app({ v: 1, view: 1 }), view), { native: true, why: "" });
  assert.equal((await askApp(app({ v: 1 }), view)).native, true, "an app from before the screen version has version 1");
});

test("a browser gets web calls without a reason", async () => {
  assert.deepEqual(await askApp(null, null), { native: false, why: "" });
});

test("one handler alone is not enough", async () => {
  assert.match((await askApp(app({ v: 1 }), null)).why, /only one/);
  assert.match((await askApp(null, view)).why, /only one/);
});

test("another version of the engine or of the screen gives web calls", async () => {
  assert.deepEqual(await askApp(app({ v: 2, view: 1 }), view), { native: false, why: "engine version 2" });
  assert.deepEqual(await askApp(app({ v: 1, view: 2 }), view), { native: false, why: "screen version 2" });
});

test("a refusal, a bad answer, and no answer give web calls", async () => {
  const refuses = { postMessage: () => Promise.reject(new Error("refused")) };
  assert.match((await askApp(refuses, view)).why, /refused/);
  assert.match((await askApp(app("x"), view)).why, /bad hello/);
  const silent = { postMessage: () => new Promise<unknown>(() => {}) };
  assert.match((await askApp(silent, view, 20)).why, /no answer/);
  const throws = {
    postMessage: (): Promise<unknown> => {
      throw new Error("gone");
    },
  };
  assert.match((await askApp(throws, view)).why, /gone/);
});

test("the app says that the audio of a crashed page waits", async () => {
  assert.deepEqual(await askApp(app({ v: 1, parked: true }), view), { native: true, why: "", parked: true });
  assert.deepEqual(await askApp(app({ v: 1, parked: "x" }), view), { native: true, why: "" });
});

test("the app says that the page crashed", async () => {
  assert.deepEqual(await askApp(app({ v: 1, parked: true, crashed: true }), view), { native: true, why: "", parked: true, crashed: true });
});
