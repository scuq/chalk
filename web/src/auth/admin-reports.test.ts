// 162-3: the web side of the admin reports list.
//
// These tests check four facts. listReports sends the status and the page
// in the query. resolveReport posts the resolution as JSON to the report id
// (encoded in the path) and accepts a 204. resolveReport throws an ApiError
// with the server error code. reasonLabel gives the label of a known reason
// and shows an unknown reason as it is.

import { test } from "node:test";
import assert from "node:assert/strict";

import { listReports, resolveReport } from "./admin.ts";
import { ApiError } from "./api.ts";
import { reasonLabel } from "../components/AdminReportsTab.tsx";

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

test("listReports sends the status and the page in the query", async () => {
  let url = "";
  await withFetch(
    async (u) => {
      url = u;
      return new Response(JSON.stringify({ reports: [], total: 0, limit: 50, offset: 50 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    async () => {
      const out = await listReports({ status: "resolved", limit: 50, offset: 50 });
      assert.equal(out.offset, 50);
    },
  );
  assert.equal(url, "/api/admin/reports?status=resolved&limit=50&offset=50");
});

test("resolveReport posts the resolution and accepts a 204", async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  await withFetch(
    async (url, init) => {
      seen = { url, init };
      return new Response(null, { status: 204 });
    },
    async () => {
      await resolveReport("r 1", "blocked the account");
    },
  );
  const s = seen as unknown as { url: string; init?: RequestInit };
  assert.equal(s.url, "/api/admin/reports/r%201/resolve");
  assert.equal(s.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(s.init?.body)), { resolution: "blocked the account" });
});

test("resolveReport throws the server code", async () => {
  await withFetch(
    async () =>
      new Response(JSON.stringify({ error: { code: "already_resolved", message: "x" } }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    async () => {
      await assert.rejects(resolveReport("r1", ""), (e: unknown) => e instanceof ApiError && e.code === "already_resolved");
    },
  );
});

test("the reason label is the one the reporter picked from", () => {
  assert.equal(reasonLabel("harassment"), "harassment or abuse");
  assert.equal(reasonLabel("future_reason"), "future_reason");
});
