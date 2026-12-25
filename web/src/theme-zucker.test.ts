// 126-1, 135-1, 137-3, 137-4, 137-8, 137-9, 137-10, 137-11, 147-2, 147-3: assertions about theme.css, checked against the stylesheet
// because jsdom has no layout to measure.
//
// The first is the "@ voice" shelf's flex-shrink: it must be 0, or the
// shelf gives up part of a real column overflow to the conversation list
// above it, and a one-room shelf clips mid-row (126-1; the wrong reasoning
// this replaces is in the 95-3 comment in theme.css). The measurements
// behind it are in docs/phases/PHASE-126-ZUCKERCALL.md.
//
// The second test (135-1) checks that the stylesheet has no drawer rules.
//
// Five tests (137-3) check the phone conversation rows:
//   - The row is 64px high, has 16px of side padding, and shades while pressed.
//   - The pinned rows and the filter share the 16px left edge (the head went in 147-2).
//   - Only an unread name is bold.
//   - The unread dot is at the end of the preview line.
//   - The last row of a shelf has no bottom border.
//
// Two tests (137-4) check the phone list section rows:
//   - The three rows that expand carry a chevron. Parking and threads were rows
//     without one in 137-4, and 137-10 made them head buttons. 147-2 made them
//     tabs of the bottom bar, and no tab has a chevron.
//   - The chevron turns with aria-expanded, the sublists fade in, and a pressed row shades.
//
// Four tests (137-8, 137-11) check the friends bar and the friend chips:
//   - The bar has no label while it shows chips, and the count and the chevron
//     sit at its right end (137-11).
//   - The chips wrap to two lines beside a 44px toggle, and the name cut comes
//     from the measured fit (137-11).
//   - A chip is a 44px target around a pill, no chip paints before it is measured,
//     and the resize watcher attaches when the line appears.
//
// Three tests (137-9) check the filter bar:
//   - The bar is the first row of the list, with the name field, a close button
//     (147-2), and one chip for each kind.
//   - Closing the bar clears the text and the kind, and an open bar hides the
//     rows that are not conversations (only the friends row since 137-10).
//   - A filter opens the voice and hidden shelves on a hit, and "no matches"
//     counts all three lists.
//
// Two tests (147-2) check the bottom bar. They replace the two 137-10 tests of
// the list head:
//   - The bar holds the chats, park, threads, remind, and more tabs in order.
//     The more sheet holds filter, add a friend, and new channel in order. The
//     park tab carries the name of the parking lot.
//   - A tab is a 48px target. The active tab has the selected background and
//     the accent color. A pending tab has the accent line. The labels hide
//     below 360px.
//
// Two tests (147-3) check the voice tab and the voice view:
//   - The voice tab sits after chats and shows only with a voice room. It has
//     the live dot, which reuses the live indicator, and the count.
//   - Voice rooms leave the chats view, the voice view lists them, and the
//     voice shelf shows in chats only for a filter hit.
//
// One test (147-2) checks the footer slot of the bottom bar:
//   - The slot renders on the whole phone layout, and only the list screen
//     fills it. An empty slot is hidden.
//
// 135-5 removed the call bar margin test with the bar it checked. The
// phone call bar has its own assertions in theme-phone-call.test.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const THEME_CSS = join(resolve(process.cwd(), "src"), "theme.css");
const css = readFileSync(THEME_CSS, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function block(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|[};])\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(m, `no parsable "${selector} { ... }" rule`);
  return m[1];
}

test("a zucker shelf keeps its rows whole when the list below overflows", () => {
  const decls = block(".chalk-zucker-rows--shelf");
  const flex = /flex:\s*([^;]+);/.exec(decls);
  assert.ok(flex, "the shelf declares no flex shorthand");
  const [grow, shrink] = flex[1].trim().split(/\s+/);
  assert.equal(grow, "0", "the shelf must not grow into the list");
  assert.equal(shrink, "0", "the shelf must not give up its rows to the list");
  assert.match(decls, /max-height:\s*\d+vh/, "the shelf keeps its viewport cap and scrolls past it");
});

test("a conversation row is 64px high, 16px in from the edge, and shades while pressed", () => {
  const row = block(".chalk-zucker-row");
  assert.match(row, /min-height:\s*64px;/);
  assert.match(row, /padding:\s*var\(--chalk-s2\) var\(--chalk-s4\);/);
  assert.match(row, /touch-action:\s*manipulation;/);
  assert.match(block(".chalk-zucker-row:active"), /background:\s*var\(--chalk-bg-hover\);/);
});

test("the pinned rows and the filter share the rows' 16px left edge", () => {
  assert.match(block(".chalk-zucker-pinned"), /padding:\s*0 var\(--chalk-s4\);/);
  assert.match(block(".chalk-zucker-filter"), /padding:\s*var\(--chalk-s2\) var\(--chalk-s4\) 0 var\(--chalk-s4\);/);
});

// Every bundled font has only a 400 face and a 700 face, so a weight of 600
// renders bold. A read name keeps the regular weight, so that bold means unread.
test("only an unread name is bold, and the colour does not change", () => {
  const name = block(".chalk-zucker-row-name");
  assert.doesNotMatch(name, /font-weight/);
  assert.match(name, /color:\s*var\(--chalk-fg-bright\);/);
  const unread = block(".chalk-zucker-row--unread .chalk-zucker-row-name");
  assert.match(unread, /font-weight:\s*700;/);
  assert.doesNotMatch(unread, /color:/);
});

test("the unread dot sits at the end of the preview line, so the times line up on every row", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  assert.match(
    list,
    /<span class="chalk-zucker-row-bottom">[\s\S]*?\{r\.unread && <UnreadDot mention=\{r\.mention\} \/>\}\s*<\/span>\s*<\/span>\s*<\/button>/,
  );
  assert.match(block(".chalk-zucker-row-bottom"), /display:\s*flex;/);
  assert.match(block(".chalk-zucker-row-preview"), /flex:\s*1 1 auto;/);
});

test("the three rows that expand carry a chevron, and the rows that open a screen do not", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  const chevrons = list.match(/<span class="chalk-zucker-chevron" aria-hidden="true"><ChevronIcon \/><\/span>/g) ?? [];
  assert.equal(chevrons.length, 3);
  for (const id of ["zucker-friends", "zucker-voice", "zucker-hidden-toggle"]) {
    const at = list.indexOf(`data-testid="${id}"`);
    assert.ok(at > 0, id);
    assert.match(list.slice(at, list.indexOf("</button>", at)), /chalk-zucker-chevron/, `${id} has no chevron`);
  }
  for (const id of ["zucker-parking", "zucker-threads", "zucker-reminders"]) {
    const at = list.indexOf(`data-testid="${id}"`);
    assert.ok(at > 0, id);
    assert.doesNotMatch(list.slice(at, list.indexOf("</button>", at)), /chalk-zucker-chevron/, `${id} has a chevron`);
  }
  assert.doesNotMatch(list, /"▾" : "▸"/);
});

test("the chevron turns with aria-expanded on the duration token, and a sublist fades in", () => {
  assert.match(block('.chalk-zucker-pinned[aria-expanded="true"] .chalk-zucker-chevron'), /transform:\s*rotate\(90deg\);/);
  assert.match(block(".chalk-zucker-chevron"), /transition:\s*transform var\(--chalk-dur\);/);
  assert.match(block(".chalk-zucker-friends,\n  .chalk-zucker-rows--shelf"), /animation:\s*chalk-zucker-shelf-in var\(--chalk-dur\)/);
  assert.match(block(".chalk-zucker-pinned:active"), /background:\s*var\(--chalk-bg-hover\);/);
});

test("the friends bar has no label while it shows chips, and the count and chevron sit at its right end", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  const bar = list.slice(list.indexOf('class="chalk-zucker-friendsbar"'), list.indexOf('class="chalk-zucker-friends"'));
  // The label shows only when there are no chips: an open list, or no friends.
  assert.match(bar, /\{friendsOpen \|\| friends\.length === 0 \? \(\s*<span class="chalk-zucker-friendsbar-label">@ friends<\/span>\s*\) : \(\s*<FriendChips/);
  assert.match(bar, /onMore=\{\(\) => setFriendsOpen\(true\)\}/);
  assert.ok(bar.indexOf("<FriendChips") < bar.indexOf('data-testid="zucker-friends"'), "the toggle must come after the chips");
  assert.match(bar, /\{onlineCount\}\/\{friends\.length\}\s*<\/span>/);
  assert.doesNotMatch(bar, /online\s*<\/span>/);
  // The count alone says little to a screen reader, so the button names it.
  assert.match(bar, /aria-label=\{`friends, \$\{onlineCount\} of \$\{friends\.length\} online`\}/);
});

test("the chips wrap to two lines beside a 44px toggle, and the name cut comes from the measured fit", () => {
  const chips = block(".chalk-zucker-chips");
  assert.match(chips, /flex-wrap:\s*wrap;/);
  assert.match(chips, /max-height:\s*88px;/);
  assert.match(chips, /overflow:\s*hidden;/);
  assert.match(chips, /flex:\s*1 1 0;/);
  const toggle = block(".chalk-zucker-friends-toggle");
  assert.match(toggle, /flex:\s*0 0 auto;/);
  assert.match(toggle, /height:\s*44px;/);
  assert.match(block('.chalk-zucker-friends-toggle[aria-expanded="true"] .chalk-zucker-chevron'), /transform:\s*rotate\(90deg\);/);
  assert.match(block(".chalk-zucker-chip-name"), /max-width:\s*var\(--chalk-chip-name-max, none\);/);
  const chipsSrc = readFileSync(join(resolve(process.cwd(), "src"), "components", "FriendChips.tsx"), "utf8");
  assert.match(chipsSrc, /--chalk-chip-name-max:\$\{Math\.floor\(fit\.nameCap\)\}px/);
});

test("a chip is a 44px target around a small pill, and no chip paints before it is measured", () => {
  assert.match(block(".chalk-zucker-chip"), /height:\s*44px;/);
  assert.match(block(".chalk-zucker-chip-pill"), /border:\s*1px solid var\(--chalk-border\);/);
  assert.match(block(".chalk-zucker-chips--measuring"), /visibility:\s*hidden;/);
  // An ellipsis costs one letter of a four-letter name. The pill edge shows the cut.
  assert.match(block(".chalk-zucker-chip-name"), /text-overflow:\s*clip;/);
  // The line does not exist while there are no friends. The resize watcher
  // must attach when the line appears, not only at the first render.
  const chipsSrc = readFileSync(join(resolve(process.cwd(), "src"), "components", "FriendChips.tsx"), "utf8");
  assert.match(chipsSrc, /ro\.observe\(el\);\s*return \(\) => ro\.disconnect\(\);\s*\}, \[empty\]\);/);
});

test("the filter bar is the first row of the list, with the name field, a close button, and one chip for each kind", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  const root = list.indexOf('data-testid="zucker-list"');
  const bar = list.indexOf('class="chalk-zucker-filter"');
  const friends = list.indexOf('data-testid="zucker-friends"');
  assert.ok(root > 0 && root < bar && bar < friends, "the bar must come before the pinned rows");
  assert.doesNotMatch(list, /chalk-zucker-head/);
  assert.match(list.slice(bar, friends), /data-testid="zucker-filter-close"/);
  assert.match(list, /ZUCKER_KINDS\.map\(\(k\) => \(\s*<button[\s\S]*?aria-pressed=\{kind === k\.kind\}/);
  const kinds = block(".chalk-zucker-kinds");
  assert.match(kinds, /flex-wrap:\s*nowrap;/);
  assert.match(kinds, /overflow-x:\s*auto;/);
  assert.match(block(".chalk-zucker-kind--on .chalk-zucker-chip-pill"), /border-color:\s*var\(--chalk-fg-bright\);/);
});

test("closing the bar clears the text and the kind, and an open bar hides the rows that are not conversations", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  assert.match(list, /const closeFilter = \(\) => \{\s*setFilter\(""\);\s*setKind\("all"\);\s*setFilterOpen\(false\);\s*\};/);
  assert.match(list, /onClick=\{closeFilter\}/);
  assert.equal(list.match(/\{!filterOpen && \(/g)?.length, 1);
});

test("a filter opens the voice and hidden shelves on a hit, and no matches counts all three lists", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  assert.match(list, /const voiceShowing = filtering \? shownVoice\.length > 0 : voiceOpen;/);
  assert.match(list, /const hiddenShowing = filtering \? shownHidden\.length > 0 : hiddenOpen;/);
  assert.match(list, /\{filtering && visibleRows\.length === 0 && shownVoice\.length === 0 && shownHidden\.length === 0 && \(/);
});

// 147-2: the order of the tabs and of the sheet items, and the rule that the remind tab always shows.
test("the bottom bar holds chats, park, threads, remind, and more, and more holds filter, add friend, and new channel", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  const dock = list.slice(list.indexOf('class="chalk-zucker-dock"'));
  assert.ok(dock.length > 0 && list.indexOf('class="chalk-zucker-dock"') > list.indexOf('data-testid="zucker-rows"'), "the dock comes after the rows");
  const bar = dock.slice(dock.indexOf('data-testid="zucker-tabbar"'));
  const order = ["zucker-tab-chats", "zucker-parking", "zucker-threads", "zucker-reminders", "zucker-more"].map((id) => bar.indexOf(`data-testid="${id}"`));
  assert.ok(order.every((at) => at > 0), "a tab is missing");
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  for (const label of ["chats", "park", "threads", "remind", "more"]) {
    assert.match(bar, new RegExp(`<span class="chalk-zucker-tab-label">${label}</span>`));
  }
  const sheet = dock.slice(dock.indexOf('data-testid="zucker-more-sheet"'), dock.indexOf('data-testid="zucker-tabbar"'));
  const items = ["zucker-filter-toggle", "zucker-add-friend", "zucker-new-channel"].map((id) => sheet.indexOf(`data-testid="${id}"`));
  assert.ok(items.every((at) => at > 0), "a sheet item is missing");
  assert.deepEqual([...items].sort((a, b) => a - b), items);
  // The reminders tab always shows, so the tabs do not move; the line marks "due".
  assert.doesNotMatch(bar, /\{remindersActive > 0 && \(\s*<button/);
  assert.match(bar, /remindersFired > 0 \? "chalk-zucker-tab--pending" : ""/);
  assert.match(bar, /threadsUnread > 0 \? "chalk-zucker-tab--pending" : ""/);
  // The parking lot can have any name, so the tab carries it for a screen reader.
  assert.match(bar, /aria-label=\{`park: \$\{parkingName\}`\}/);
});

// 147-2: the tab size, the active and pending looks, and the narrow phone rule.
test("a tab is a 48px target, the active one is coloured, a pending one has the accent line, and labels go below 360px", () => {
  const tab = block(".chalk-zucker-tab");
  assert.match(tab, /height:\s*48px;/);
  assert.match(tab, /flex:\s*1 1 0;/);
  assert.match(block(".chalk-zucker-tabbar"), /padding-bottom:\s*env\(safe-area-inset-bottom\);/);
  const active = block(".chalk-zucker-tab--active");
  assert.match(active, /background:\s*var\(--chalk-bg-selected\);/);
  assert.match(active, /color:\s*var\(--chalk-accent\);/);
  assert.doesNotMatch(css, /\.chalk-zucker-tab--active::before/);
  assert.match(block(".chalk-zucker-tab--pending::before"), /background:\s*var\(--chalk-accent\);/);
  assert.match(css, /@media \(max-width: 359px\) \{\s*\.chalk-zucker-tab-label \{\s*display:\s*none;/);
  assert.match(block(".chalk-zucker-more-item"), /min-height:\s*48px;/);
  assert.match(block(".chalk-zucker-add"), /width:\s*44px;/);
});

test("the last row of a shelf leaves the bottom line to the shelf", () => {
  assert.match(block(".chalk-zucker-rows--shelf li:last-child .chalk-zucker-row"), /border-bottom:\s*none;/);
});

test("the stylesheet has no drawer rules", () => {
  for (const gone of [".chalk-nav-toggle", ".chalk-nav-backdrop", ".chalk-drawer-", ".chalk-app--nav-open"]) {
    assert.equal(css.includes(gone), false, `${gone} is still in theme.css`);
  }
});

// 147-3: the order of the tabs, the rule that the tab needs a room, and the live dot.
test("the voice tab sits after chats, shows only with a voice room, and carries the live dot and the count", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  const bar = list.slice(list.indexOf('data-testid="zucker-tabbar"'));
  const chats = bar.indexOf('data-testid="zucker-tab-chats"');
  const voice = bar.indexOf('data-testid="zucker-tab-voice"');
  const park = bar.indexOf('data-testid="zucker-parking"');
  assert.ok(chats > 0 && chats < voice && voice < park, "the order is chats, voice, park");
  assert.match(bar, /\{voiceRows\.length > 0 && \(\s*<button[\s\S]*?data-testid="zucker-tab-voice"/);
  // The dot reuses the live indicator, so it blinks as the desktop one does and
  // stays on under reduced motion.
  // 157-1: After five minutes the dot takes the still class.
  assert.match(
    bar,
    /<span class="chalk-zucker-tab-live"[^>]*>\s*<span class=\{voiceLiveBlinking \? "chalk-rec-dot" : "chalk-rec-dot chalk-rec-dot--still"\} \/>/,
  );
  assert.match(block(".chalk-zucker-tab-live"), /color:\s*var\(--chalk-error\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.chalk-rec-dot \{\s*animation:\s*none;/);
  assert.match(list, /<span class="chalk-zucker-tab-label">voice<\/span>/);
});

// 147-3: the views split the rooms from the chats, and a filter still finds a room.
test("voice rooms leave the chats view, the voice view lists them, and a filter still finds them from chats", () => {
  const list = readFileSync(join(resolve(process.cwd(), "src"), "components", "ZuckerList.tsx"), "utf8");
  assert.match(list, /const inVoice = view === "voice" && voiceRows\.length > 0;/);
  assert.match(list, /\(inVoice \? shownVoice : visibleRows\)\.map\(/);
  // In the chats view the voice shelf shows only for a filter hit.
  assert.match(list, /\{!inVoice && filtering && shownVoice\.length > 0 && \(\s*<>\s*<button[\s\S]*?data-testid="zucker-voice"/);
  assert.match(list, /\{!inVoice && hiddenRows\.length > 0 && \(/);
});

// 147-2: the slot must render in the same commit as the list. Then the list
// restores its scroll offset with the bar in place.
test("the footer slot for the bottom bar stays mounted on the phone, so the list restores its place with the bar in it", () => {
  const app = readFileSync(join(resolve(process.cwd(), "src"), "components", "App.tsx"), "utf8");
  assert.match(app, /\{zuckerActive && <div class="chalk-footer-dock" ref=\{setPhoneDock\} \/>\}/);
  assert.match(app, /dockTarget=\{zuckerScreen === "list" \? phoneDock : null\}/);
  assert.match(block(".chalk-footer-dock:empty"), /display:\s*none;/);
});
