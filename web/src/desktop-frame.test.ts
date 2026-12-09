// 151-13b: the compact title bar of the Windows app, as the page sees it.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { compactBarShown, desktopFramePresent, noteFrameState, setCompact, setFrameActive, toFrameState, windowAction } from "./desktop-frame";

class FakeFrame {
  sets: [boolean, boolean][] = [];
  windows: string[] = [];
  async get(): Promise<unknown> {
    return { compact: true, maximized: false, fullscreen: false };
  }
  async set(compact: boolean, active: boolean): Promise<unknown> {
    this.sets.push([compact, active]);
    return true;
  }
  async window(action: string): Promise<unknown> {
    this.windows.push(action);
    return true;
  }
  subscribe(): () => void {
    return () => {};
  }
}

const g = globalThis as unknown as { window?: unknown };
function withFrame(frame: unknown): void {
  g.window = { chalkDesktop: { shell: "chalk-windows/test", frame } };
}

// This test must run first: it needs the module state before the shell sends any state.
test("a claim before the shell's state stores no option, and the first state sends it", () => {
  const frame = new FakeFrame();
  withFrame(frame);
  setFrameActive(true);
  assert.deepEqual(frame.sets, []);
  noteFrameState({ compact: false, maximized: false, fullscreen: false });
  assert.deepEqual(frame.sets, [[false, true]]);
  noteFrameState({ compact: true, maximized: true, fullscreen: false });
  assert.deepEqual(frame.sets, [[false, true]]);
  setFrameActive(false);
  assert.deepEqual(frame.sets, [[false, true], [true, false]]);
  delete g.window;
});

test("presence needs get, set, window, and subscribe", () => {
  withFrame(new FakeFrame());
  assert.equal(desktopFramePresent(), true);
  withFrame({ get: () => null, set: () => null, subscribe: () => () => {} });
  assert.equal(desktopFramePresent(), false);
  g.window = { chalkDesktop: { shell: "chalk-macos/1" } };
  assert.equal(desktopFramePresent(), false);
  delete g.window;
  assert.equal(desktopFramePresent(), false);
});

test("toFrameState is total", () => {
  assert.equal(toFrameState(null), null);
  assert.equal(toFrameState("x"), null);
  assert.deepEqual(toFrameState({}), { compact: false, maximized: false, fullscreen: false });
  assert.deepEqual(toFrameState({ compact: "yes", maximized: true, fullscreen: 1 }), { compact: false, maximized: true, fullscreen: false });
});

test("the page draws the compact bar only with the option on, outside fullscreen, in the desktop layout", () => {
  const on = { compact: true, maximized: false, fullscreen: false };
  assert.equal(compactBarShown(on, false), true);
  assert.equal(compactBarShown(on, true), false);
  assert.equal(compactBarShown({ ...on, fullscreen: true }, false), false);
  assert.equal(compactBarShown({ ...on, compact: false }, false), false);
  assert.equal(compactBarShown(null, false), false);
});

test("each request carries the option and the layout, and the layout is sent only on a change", async () => {
  const frame = new FakeFrame();
  withFrame(frame);
  setCompact(true);
  setFrameActive(true);
  setFrameActive(false);
  setFrameActive(false);
  setCompact(false);
  setFrameActive(true);
  windowAction("maximize");
  assert.deepEqual(frame.sets, [[true, false], [true, true], [true, false], [false, false], [false, true]]);
  assert.deepEqual(frame.windows, ["maximize"]);
  delete g.window;
  // Outside the Windows app the calls do nothing.
  setCompact(true);
  windowAction("close");
});

test("the compact header is a drag area, and its buttons, links, inputs, and menus are not", () => {
  const css = readFileSync(join(resolve(process.cwd(), "src"), "theme.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const drag = css.match(/:root\[data-win-frame="compact"\] \.chalk-header \{([^}]*)\}/);
  assert.ok(drag, "the compact header rule exists");
  assert.match(drag[1], /(^|[^-])app-region:\s*drag/);
  const noDrag = css.match(/((?::root\[data-win-frame="compact"\] \.chalk-header [^,{]+,?\s*)+)\{([^}]*)\}/);
  assert.ok(noDrag, "the opt-out rule exists");
  for (const sel of ["button", "a", "input", "select", '[role="menu"]']) {
    assert.ok(noDrag[1].includes(`.chalk-header ${sel}`), `${sel} opts out of the drag area`);
  }
  assert.match(noDrag[2], /(^|[^-])app-region:\s*no-drag/);
});
