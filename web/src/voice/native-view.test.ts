import { test } from "node:test";
import assert from "node:assert/strict";
import { VIEW_EVENT, colorHex, fontKind, isDark, listenUIActions, nativeViewHandler, parseUIAction } from "./native-view";

test("the handler is read by its shape", () => {
  const h = { postMessage: async () => true };
  assert.equal(nativeViewHandler({ webkit: { messageHandlers: { chalkCallView: h } } }), h);
  assert.equal(nativeViewHandler({ webkit: { messageHandlers: { chalkCall: h } } }), null);
  assert.equal(nativeViewHandler(undefined), null);
});

test("only known actions with the right values pass", () => {
  for (const action of ["close", "chat", "settings", "join", "flip", "person-close", "person-mute", "person-large"]) assert.deepEqual(parseUIAction({ action, extra: 1 }), { action });
  assert.deepEqual(parseUIAction({ action: "control", id: "leave" }), { action: "control", id: "leave" });
  assert.deepEqual(parseUIAction({ action: "tile-double", key: "u:d" }), { action: "tile-double", key: "u:d" });
  assert.deepEqual(parseUIAction({ action: "person-volume", value: 2 }), { action: "person-volume", value: 2 });
  for (const bad of [null, "close", {}, { action: "rm" }, { action: "control", id: "x" }, { action: "tile", key: "" }, { action: "tile", key: 1 }, { action: "person-volume", value: 2.1 }, { action: "person-volume", value: NaN }, { action: "person-volume", value: "1" }])
    assert.equal(parseUIAction(bad), null, JSON.stringify(bad));
});

test("the listener passes checked actions and stops", () => {
  const t = new EventTarget(), got: unknown[] = [];
  const stop = listenUIActions((a) => got.push(a), t);
  t.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: { action: "join" } }));
  t.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: { action: "nope" } }));
  stop();
  t.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: { action: "join" } }));
  assert.deepEqual(got, [{ action: "join" }]);
});

test("colors, darkness, and the kind of the font", () => {
  assert.equal(colorHex([5, 8, 255, 255]), "#0508ff");
  assert.deepEqual([isDark("#050805"), isDark("#f7f3e8")], [true, false]);
  assert.deepEqual(['"Hack", ui-monospace, monospace', "system-ui, Arial, sans-serif", 'Georgia, "Times New Roman", serif', "Foo"].map(fontKind), ["mono", "sans", "serif", "sans"]);
});
