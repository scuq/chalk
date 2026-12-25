// 161-3: the owner of a channel changes after an account deletion.
//
// The server hands the channels of a deleted user to another member and
// sends the new owner in the member_removed summary. These tests check that
// channel_owner_set replaces the owner, and that it changes nothing for the
// same owner, an empty owner, or an unknown channel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reducer } from "./reducer.ts";
import { initialState, type AppState, type ChannelSummary } from "./types.ts";

const CH = "chan-1";

function channel(id: string, createdBy: string): ChannelSummary {
  return {
    id,
    name: id,
    isDM: false,
    createdBy,
    createdAt: new Date(0),
    memberIDs: ["user-me", "user-bob"],
    members: [{ userID: "user-me", handle: "me" }, { userID: "user-bob", handle: "bob" }],
    currentKeyVersion: 1,
    rotationPending: false,
    governanceMode: "dictator",
    channelType: "text",
    groupName: "General",
    lastSeq: 0,
    lastReadSeq: 0,
  };
}

function baseState(): AppState {
  return {
    ...initialState,
    parked: false,
    user: { id: "user-me", device: "dev-me", handle: "me" },
    channels: { [CH]: channel(CH, "user-gone") },
  };
}

test("a new owner from the server replaces the deleted owner", () => {
  const s = reducer(baseState(), { kind: "channel_owner_set", channelID: CH, createdBy: "user-bob" });
  assert.equal(s.channels[CH].createdBy, "user-bob");
});

test("the same owner, an empty owner, or an unknown channel changes nothing", () => {
  const base = baseState();
  assert.equal(reducer(base, { kind: "channel_owner_set", channelID: CH, createdBy: "user-gone" }), base);
  assert.equal(reducer(base, { kind: "channel_owner_set", channelID: CH, createdBy: "" }), base);
  assert.equal(reducer(base, { kind: "channel_owner_set", channelID: "nope", createdBy: "user-bob" }), base);
});
