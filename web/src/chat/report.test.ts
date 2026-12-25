// 162-2: the web side of the report function.
//
// These tests check six facts. buildReport takes the ids and the time of the
// message in milliseconds, and trims the note. The text is in the excerpt only
// if the reporter chooses to share it. clampRunes counts code points, as the
// server does, and cuts the note and the excerpt to their limits. reportMessage
// sends a POST to /api/reports with the session of the page and the exact body,
// and returns the id. A refusal throws a SignupApiError with the server code.
// Each refusal code has its own message without the server text, an unknown
// code carries the server text, and a network error says that the report was
// not sent.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  REPORT_EXCERPT_MAX,
  REPORT_NOTE_MAX,
  buildReport,
  clampRunes,
  reportErrorMessage,
  reportMessage,
} from "./report.ts";
import { SignupApiError } from "../auth/signup-v2-api.ts";

function withFetch(
  impl: (url: string, init?: RequestInit) => Promise<Response>,
  run: () => Promise<void>,
): Promise<void> {
  const orig = globalThis.fetch;
  globalThis.fetch = impl as unknown as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = orig;
  });
}

const msg = { channelID: "c1", id: "m1", ts: new Date(1_700_000_000_123) };

test("buildReport takes the ids and the wire time of the message", () => {
  const r = buildReport(msg, "spam", "  buy now  ", false, "secret text");
  assert.deepEqual(r, {
    channel_id: "c1",
    message_id: "m1",
    message_ts: 1_700_000_000_123,
    reason: "spam",
    note: "buy now",
    excerpt: "",
  });
});

test("buildReport shares the text only when the reporter chooses it", () => {
  assert.equal(buildReport(msg, "other", "", false, "hello").excerpt, "");
  assert.equal(buildReport(msg, "other", "", true, " hello ").excerpt, "hello");
});

test("clampRunes counts code points as the server does", () => {
  const emoji = "😀".repeat(REPORT_EXCERPT_MAX + 5);
  const out = clampRunes(emoji, REPORT_EXCERPT_MAX);
  assert.equal(Array.from(out).length, REPORT_EXCERPT_MAX);
  assert.equal(clampRunes("abc", 3), "abc");
  assert.equal(Array.from(buildReport(msg, "other", "x".repeat(REPORT_NOTE_MAX + 1), false, "").note).length, REPORT_NOTE_MAX);
});

test("reportMessage posts the report and returns the id", async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  await withFetch(
    async (url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify({ id: "r1" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    },
    async () => {
      const out = await reportMessage(buildReport(msg, "harassment", "", true, "hi"));
      assert.deepEqual(out, { id: "r1" });
    },
  );
  const s = seen as unknown as { url: string; init?: RequestInit };
  assert.equal(s.url, "/api/reports");
  assert.equal(s.init?.method, "POST");
  assert.equal(s.init?.credentials, "same-origin");
  assert.deepEqual(JSON.parse(String(s.init?.body)), {
    channel_id: "c1",
    message_id: "m1",
    message_ts: 1_700_000_000_123,
    reason: "harassment",
    note: "",
    excerpt: "hi",
  });
});

test("reportMessage throws the server's error code", async () => {
  await withFetch(
    async () =>
      new Response(JSON.stringify({ error: { code: "already_reported", message: "x" } }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    async () => {
      await assert.rejects(
        reportMessage(buildReport(msg, "spam", "", false, "")),
        (e: unknown) => e instanceof SignupApiError && e.status === 409 && e.code === "already_reported",
      );
    },
  );
});

test("every refusal of the endpoint has its own message", () => {
  const codes = ["already_reported", "own_message", "message_not_found", "rate_limited", "too_long", "guest_forbidden", "invalid_session"];
  const seen = new Set<string>();
  for (const c of codes) {
    const t = reportErrorMessage(new SignupApiError(400, c, "server text"));
    assert.ok(!t.includes("server text"), c);
    seen.add(t);
  }
  assert.equal(seen.size, codes.length);
  assert.match(reportErrorMessage(new SignupApiError(500, "report_failed", "boom")), /not sent: boom/);
  const orig = console.error;
  console.error = () => {};
  try {
    assert.match(reportErrorMessage(new TypeError("network")), /not sent/);
  } finally {
    console.error = orig;
  }
});
