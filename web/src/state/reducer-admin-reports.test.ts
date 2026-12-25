// 162-3: the admin panel's reports tab in the reducer. What matters: the tab
// starts on open reports with no list. A status change starts again at the
// first page. A load records the page, and a failed load keeps the last
// list. A resolve marks the row pending, and a success or a failure both
// make the panel load the list again. A failure also records why. Leaving
// the panel resets the tab.

import { test } from "node:test";
import assert from "node:assert/strict";
import { reducer } from "./reducer.ts";
import { initialState, type AppState } from "./types.ts";
import type { AdminReport } from "../auth/admin.ts";

function s(): AppState {
  return reducer(initialState, { kind: "admin_tab_change", tab: "reports" });
}

const report = (id: string): AdminReport => ({
  id,
  reporter_id: "u1",
  reporter_username: "rep_alice",
  reported_user_id: "u2",
  reported_username: "rep_bob",
  channel_id: "c1",
  channel_name: "general",
  message_id: "m1",
  message_ts: "2026-12-25T10:00:00Z",
  reason: "spam",
  note: "",
  excerpt: "",
  created_at: "2026-12-25T10:01:00Z",
  resolved_at: null,
  resolved_by: null,
  resolution: "",
});

test("the reports tab starts on open reports, unloaded", () => {
  const st = s();
  assert.equal(st.adminPanel.activeTab, "reports");
  assert.equal(st.adminPanel.reports.status, "open");
  assert.equal(st.adminPanel.reports.offset, 0);
  assert.deepEqual(st.adminPanel.reports.reports, []);
});

test("a status change starts again at the first page", () => {
  let st = reducer(s(), { kind: "admin_reports_page_change", offset: 50 });
  assert.equal(st.adminPanel.reports.offset, 50);
  st = reducer(st, { kind: "admin_reports_status_change", status: "resolved" });
  assert.equal(st.adminPanel.reports.status, "resolved");
  assert.equal(st.adminPanel.reports.offset, 0);
});

test("a load records the page, and a failure keeps the last list", () => {
  let st = reducer(s(), { kind: "admin_reports_load_start" });
  assert.equal(st.adminPanel.reports.loading, true);
  st = reducer(st, { kind: "admin_reports_load_succeeded", reports: [report("r1")], total: 1, limit: 50, offset: 0 });
  assert.equal(st.adminPanel.reports.loading, false);
  assert.equal(st.adminPanel.reports.total, 1);
  st = reducer(st, { kind: "admin_reports_load_failed", message: "not_admin: x" });
  assert.equal(st.adminPanel.reports.loadError, "not_admin: x");
  assert.equal(st.adminPanel.reports.reports.length, 1);
});

test("a resolve marks the row pending, and either answer loads the list again", () => {
  let st = reducer(s(), { kind: "admin_reports_resolve_start", id: "r1" });
  assert.equal(st.adminPanel.reports.pendingResolveID, "r1");
  const tick = st.adminPanel.reports.refreshTick;
  const ok = reducer(st, { kind: "admin_reports_resolve_succeeded", id: "r1" });
  assert.equal(ok.adminPanel.reports.pendingResolveID, null);
  assert.equal(ok.adminPanel.reports.refreshTick, tick + 1);
  const bad = reducer(st, { kind: "admin_reports_resolve_failed", id: "r1", message: "already_resolved: x" });
  assert.equal(bad.adminPanel.reports.pendingResolveID, null);
  assert.equal(bad.adminPanel.reports.resolveError, "already_resolved: x");
  assert.equal(bad.adminPanel.reports.refreshTick, tick + 1);
  const cleared = reducer(bad, { kind: "admin_reports_resolve_error_dismissed" });
  assert.equal(cleared.adminPanel.reports.resolveError, null);
});

test("leaving the panel resets the reports tab", () => {
  let st = reducer(s(), { kind: "admin_reports_status_change", status: "all" });
  st = reducer(st, { kind: "route_to_chat" });
  assert.equal(st.adminPanel.reports.status, "open");
});
