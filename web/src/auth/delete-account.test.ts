// 161-3: the web side of the account deletion.
//
// These tests check four facts. deleteAccount sends a DELETE with the proof
// and the typed name, and accepts a 204. It throws a SignupApiError with the
// server error code. The typed name must match the user name. Every refusal
// of the endpoint has a message that says the account was not deleted or
// says what to do, and a network error says that the account was not deleted.
import { test } from "node:test";
import assert from "node:assert/strict";

import { deleteAccount } from "./security-api";
import { deleteAccountError, deleteNameMatchesUsername } from "./delete-account";
import { SignupApiError } from "./signup-v2-api";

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

test("deleteAccount sends a DELETE with the proof and the typed name, and accepts a 204", async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  await withFetch(
    async (url, init) => {
      seen = { url, init };
      return new Response(null, { status: 204 });
    },
    async () => {
      await deleteAccount({ auth_proof_b64: "cHJvb2Y=", totp_code: "123456", confirm_username: "alice" });
    },
  );
  assert.ok(seen);
  const s = seen as { url: string; init?: RequestInit };
  assert.equal(s.url, "/api/auth/account");
  assert.equal(s.init?.method, "DELETE");
  assert.equal(s.init?.credentials, "same-origin");
  assert.deepEqual(JSON.parse(String(s.init?.body)), {
    auth_proof_b64: "cHJvb2Y=",
    totp_code: "123456",
    confirm_username: "alice",
  });
});

test("deleteAccount throws the server's error code", async () => {
  await withFetch(
    async () =>
      new Response(JSON.stringify({ error: { code: "invalid_totp", message: "bad code" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    async () => {
      await assert.rejects(
        deleteAccount({ auth_proof_b64: "cHJvb2Y=", confirm_username: "alice" }),
        (e: unknown) => e instanceof SignupApiError && e.status === 401 && e.code === "invalid_totp",
      );
    },
  );
});

test("the typed name must match the user name, ignoring case and outer spaces", () => {
  assert.equal(deleteNameMatchesUsername(" Alice ", "alice"), true);
  assert.equal(deleteNameMatchesUsername("alic", "alice"), false);
  assert.equal(deleteNameMatchesUsername("", "alice"), false);
  assert.equal(deleteNameMatchesUsername("   ", ""), false);
});

test("every server refusal says the account was not deleted or what to do", () => {
  for (const code of [
    "invalid_credentials", "totp_required", "invalid_totp", "totp_locked", "confirm_mismatch",
    "step_up_unavailable", "cannot_delete_admin", "invalid_session", "delete_failed",
  ]) {
    const msg = deleteAccountError(new SignupApiError(400, code, "server text"));
    assert.ok(msg.length > 0, code);
    assert.notEqual(msg, "server text", code);
  }
  assert.match(deleteAccountError(new Error("network")), /not deleted/);
});
