import { test } from "node:test";
import assert from "node:assert/strict";

import {
  SETTINGS_TABS,
  SETTINGS_SECTIONS,
  SECTION_TAB,
  matchSections,
} from "./settings-nav";

test("empty or whitespace query means not filtering", () => {
  assert.equal(matchSections(""), null);
  assert.equal(matchSections("   "), null);
});

test("matches are case-insensitive substrings of title and keywords", () => {
  assert.deepEqual(matchSections("VOLUME"), new Set(["notifications"]));
  assert.deepEqual(matchSections("passke"), new Set(["passkeys"]));
  assert.ok(matchSections("theme")!.has("appearance"));
});

test("the keyboard cheat sheet is findable by what it is called", () => {
  for (const q of ["keyboard", "shortcuts", "hotkeys"]) {
    assert.ok(matchSections(q)!.has("shortcuts"), `"${q}" missed the section`);
  }
  assert.equal(SECTION_TAB["shortcuts"], "chat");
});

// 93-1: the layout-width pref has no word in common with "appearance", so
// only its keywords can lead anyone to it.
test("the layout width setting is findable by what it is called", () => {
  for (const q of ["full width", "wide", "ultrawide", "margins", "fullscreen"]) {
    assert.ok(matchSections(q)!.has("appearance"), `"${q}" missed the section`);
  }
  assert.equal(SECTION_TAB["appearance"], "appearance");
});

test("157-1: the live-dot blink setting is findable by what it is called", () => {
  for (const q of ["live dot", "blink", "blinking"]) {
    assert.ok(matchSections(q)!.has("appearance"), `"${q}" missed the section`);
  }
});

test("a term can hit several sections", () => {
  const hits = matchSections("email")!;
  assert.ok(hits.has("identity"));
  assert.ok(hits.has("email"));
});

test("multi-term queries AND together", () => {
  assert.deepEqual(matchSections("sound volume"), new Set(["notifications"]));
  assert.deepEqual(matchSections("sound theme"), new Set());
});

test("no match yields an empty set, not null", () => {
  const hits = matchSections("xyzzy");
  assert.ok(hits instanceof Set);
  assert.equal(hits.size, 0);
});

test("registry: 21 unique sections, valid tabs, keywords present", () => {
  assert.equal(SETTINGS_SECTIONS.length, 21);
  // 129-1: the seasonal figure sits on the appearance tab, and the season's
  // name finds it.
  assert.equal(SECTION_TAB["seasonal"], "appearance");
  assert.ok(matchSections("halloween")!.has("seasonal"));
  assert.ok(matchSections("ghost")!.has("seasonal"));
  // 115-1: flair sits on the appearance tab, and the words for wanting
  // motion *off* find it too.
  assert.equal(SECTION_TAB["flair"], "appearance");
  assert.ok(matchSections("reduced motion")!.has("flair"));
  assert.ok(matchSections("flame")!.has("flair"));
  const ids = new Set(SETTINGS_SECTIONS.map((s) => s.id));
  assert.equal(ids.size, SETTINGS_SECTIONS.length);
  // 83-9: the server-identity section belongs to the account tab
  assert.equal(SECTION_TAB["serveridentity"], "account");
  const tabs = new Set(SETTINGS_TABS.map((t) => t.id));
  for (const s of SETTINGS_SECTIONS) {
    assert.ok(tabs.has(s.tab), `section ${s.id} has unknown tab ${s.tab}`);
    assert.ok(s.keywords.length >= 1, `section ${s.id} has no keywords`);
    assert.equal(SECTION_TAB[s.id], s.tab);
  }
});

test("registry: every tab owns at least one section", () => {
  for (const t of SETTINGS_TABS) {
    assert.ok(
      SETTINGS_SECTIONS.some((s) => s.tab === t.id),
      `tab ${t.id} owns no sections`
    );
  }
});
