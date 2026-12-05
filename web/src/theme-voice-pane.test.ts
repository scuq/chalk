// 45-8: how the voice pane divides its height, asserted against the stylesheet.
//
// The voice pane column does not scroll: a call panel of a size the browser
// derives from video aspect ratios, a scratchpad that takes the rest, and a
// composer that must stay on screen. 150-1: the scratchpad feed itself scrolls
// inside that space. Two declarations
// hold that together, and both fail silently and only on a real layout -- the
// pane still renders, it just gives the call's height away or paints the
// control bar across somebody's face. jsdom has no layout, so nothing in
// test.mjs can catch a regression by measuring; what it CAN do is hold the two
// declarations to what they have to be. The measurements behind them are in
// docs/phases/PHASE-45-SCRATCHPAD.md.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const THEME_CSS = join(resolve(process.cwd(), "src"), "theme.css");
// Comment-stripped for the same reason theme-fonts.test.ts strips: a
// declaration stranded inside a comment reads fine in the source and does
// not exist in the browser.
const css = readFileSync(THEME_CSS, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * The declaration block of the rule with exactly this selector.
 *
 * Anchored on the end of the previous rule, because both selectors below are
 * also SUFFIXES of longer ones -- the 63-1 crowded override ends in
 * `.chalk-messages--ephemeral` too -- and a plain indexOf lands in whichever
 * comes first in the file, which is the override.
 */
function block(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|[};])\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(m, `theme.css has no parsable "${selector} { ... }" rule`);
  return m[1];
}

test("the scratchpad feed bids for no height of its own", () => {
  const decls = block(".chalk-messages--ephemeral");
  const flex = /flex:\s*([^;]+);/.exec(decls);
  assert.ok(flex, ".chalk-messages--ephemeral declares no flex");
  const [grow, shrink, basis] = flex[1].trim().split(/\s+/);
  assert.equal(grow, "1", "the feed still fills what the call leaves over");
  assert.equal(shrink, "1", "the feed is still the first thing to give way");
  // The whole point. `auto` resolves to the feed's own content height, and a
  // long call's scratchpad is taller than the call panel -- flex then splits
  // the deficit between them and the call shrinks, clipping its bottom row of
  // faces and its control bar. Sixty rows took a 545px panel down to 208px.
  assert.equal(
    basis,
    "0",
    "flex-basis must be 0: `auto` lets scratchpad text bid its own height " +
      "against the call panel, and the call loses the split",
  );
});

test("150-1: the scratchpad feed scrolls like any other chat", async () => {
  const decls = block(".chalk-messages--ephemeral");
  assert.match(decls, /overflow-y:\s*auto/, "the feed is its own scroller");
  assert.doesNotMatch(decls, /justify-content:\s*flex-end/, "flex-end in a scroller puts the top out of reach");
  assert.doesNotMatch(decls, /overflow:\s*hidden/, "a clipped feed is the old rotation");

  const { readFileSync: read } = await import("node:fs");
  const list = read(join(resolve(process.cwd(), "src"), "components", "MessageList.tsx"), "utf8");
  assert.doesNotMatch(list, /EPHEMERAL_MAX_ROWS|allMessages\.slice\(-/, "no row cap on the scratchpad");
  assert.match(list, /const paging = !!onLoadOlder;/, "the scratchpad pages back like any feed");
  // The scroller search starts at the feed itself, because the voice pane's
  // main column clips and only the feed scrolls.
  assert.match(list, /for \(let p = el \?\? null; p; p = p\.parentElement\)/);
});

test("the scratchpad feed keeps a floor", () => {
  // Basis 0 means the feed is sized entirely by what is left, so without this
  // a tall call would take all of it and there would be nowhere to read.
  assert.match(block(".chalk-messages--ephemeral"), /min-height:\s*6em/);
});

test("the call stage clips instead of spilling over its controls", () => {
  const decls = block(".chalk-main--voice .chalk-voice-stage");
  assert.match(decls, /min-height:\s*0/, "the stage must be shrinkable");
  // The tiles size themselves from their width through aspect-ratio, so
  // shrinking the stage does not shrink the grid inside it: the rows spill
  // out the bottom, and everything laid out after the stage -- the control
  // bar, the scratchpad rule -- lands on top of them.
  assert.match(
    decls,
    /overflow:\s*hidden/,
    "the stage must clip: its grid cannot shrink with it, and the overflow " +
      "is painted under the control bar",
  );
});

test("133-9: audio-only people are compact cards on the theme surface, cameras keep 16:9", () => {
  const card = block(".chalk-voice-peer.chalk-voice-peer--card");
  assert.match(card, /background:\s*var\(--chalk-bg-elev-2\)/, "a card stands off the call panel, which is bg-elev");
  assert.doesNotMatch(card, /aspect-ratio/);
  const label = block(".chalk-voice-peer--card .chalk-voice-peer-label");
  assert.match(label, /--voice-on-video:\s*var\(--chalk-fg\)/, "card text follows the theme, not the on-video white");
  assert.match(block(".chalk-voice-cards"), /display:\s*grid/);
  assert.match(block(".chalk-voice-videos"), /grid-template-columns:\s*repeat\(var\(--voice-video-cols/);
  assert.match(block(".chalk-voice-peer--grid"), /aspect-ratio:\s*16 \/ 9/);
});

test("133-10: the scratchpad explains itself when empty and keeps a one-line caption otherwise", async () => {
  const { readFileSync } = await import("node:fs");
  const { join, resolve } = await import("node:path");
  const panel = readFileSync(join(resolve(process.cwd(), "src"), "components", "VoiceCallPanel.tsx"), "utf8");
  assert.match(panel, /<span>deleted for everyone when the last person leaves<\/span>/);
  assert.doesNotMatch(panel, /keep it short/, "the long notice is gone from the call panel");
  const hide = block(".chalk-main--voice:has(.chalk-messages--ephemeral.chalk-messages--empty) .chalk-voice-scratch");
  assert.match(hide, /display:\s*none/);
  assert.match(block(".chalk-messages--ephemeral.chalk-messages--empty:has(.chalk-empty)"), /min-height:\s*0/);
});


test("133-11: three or more cameras use the short control labels, so names stay readable", async () => {
  const { readFileSync } = await import("node:fs");
  const { join, resolve } = await import("node:path");
  const panel = readFileSync(join(resolve(process.cwd(), "src"), "components", "VoiceCallPanel.tsx"), "utf8");
  assert.match(panel, /compact=\{videoTiles\.length >= 3\}/);
  assert.match(panel, /--voice-video-cols: \$\{videoGrid\(videoTiles\.length\)\.cols\}/);
});

test("133-12: the camera grids take the height the pane measured, not a hand-measured reserve", async () => {
  const { readFileSync } = await import("node:fs");
  const { join, resolve } = await import("node:path");
  const panel = readFileSync(join(resolve(process.cwd(), "src"), "components", "VoiceCallPanel.tsx"), "utf8");
  assert.match(panel, /setProperty\("--voice-media-h"/, "the panel writes the measured height");
  assert.match(panel, /new ResizeObserver/);
  assert.match(block(".chalk-voice-videos"), /grid-template-columns/);
  assert.match(block('.chalk-voice-videos[data-count="1"]'), /var\(--voice-media-h, 56vh\)/);
  assert.match(block(".chalk-voice-grid"), /var\(--voice-media-h, 56vh\)/, "the forced grid fits too");
  assert.doesNotMatch(block(".chalk-voice-peer--grid"), /max-height/, "a height cap bent the 16:9 tiles");
  assert.doesNotMatch(css, /100dvh - 5?[0-9]{2}px/, "no hand-measured reserve is left");
  assert.match(panel, /\{!hereInCall && scratchCaption\}/, "in a call the caption rides in the bar");
});

test("133-12: a tile under 220px hides its pop-out and mute-for-me buttons, so the name stays", () => {
  assert.match(block(".chalk-voice-peer--grid"), /container-type:\s*inline-size/);
  assert.match(css, /@container \(max-width: 220px\) \{\s*\.chalk-voice-peer--grid \.chalk-voice-popout,\s*\.chalk-voice-peer--grid \.chalk-voice-localmute \{\s*display:\s*none/);
});
