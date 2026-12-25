// 163-2: the block actions in the reducer. A friend list stores the blocked
// users, and a list without them keeps the last one. The friends panel can
// open the blocked tab. A refused send drops only its own pending row, from
// the channel feed and from the thread list.

import { test } from "node:test";
import assert from "node:assert/strict";
import { reducer } from "./reducer.ts";
import { initialState, type Message, type AppState } from "./types.ts";

function msg(over: Partial<Message>): Message {
  return {
    id: "srv-id",
    channelID: "chan-1",
    seq: 1,
    sender: "dev-1",
    senderUserID: "user-1",
    ts: new Date(1000),
    body: "hello",
    ...over,
  };
}

test("the friend list carries the blocked users, and a list without them keeps the last", () => {
  let s: AppState = reducer(initialState, {
    kind: "friends_loaded",
    friends: [],
    blocked: [{ userID: "u-bob", handle: "bob" }],
  });
  assert.deepEqual(s.blocked, [{ userID: "u-bob", handle: "bob" }]);
  s = reducer(s, { kind: "friends_loaded", friends: [] });
  assert.equal(s.blocked.length, 1);
  s = reducer(s, { kind: "friends_loaded", friends: [], blocked: [] });
  assert.equal(s.blocked.length, 0);
});

test("the friends panel opens the blocked tab", () => {
  const s = reducer(initialState, { kind: "friends_panel_tab_change", tab: "blocked" });
  assert.equal(s.friendsPanel.activeTab, "blocked");
});

test("a refused send drops its pending row from the feed and the thread, and nothing else", () => {
  const pending = msg({ id: "local-1", clientMsgID: "cm-1", seq: 3 });
  const other = msg({ id: "srv-2", seq: 2 });
  const reply = msg({ id: "local-2", clientMsgID: "cm-2", parentID: "srv-2", threadID: "srv-2" });
  const s0: AppState = {
    ...initialState,
    messages: { "chan-1": [other, pending] },
    threadMessages: { "srv-2": [reply] },
  };
  const s1 = reducer(s0, { kind: "message_send_refused", clientMsgID: "cm-1" });
  assert.deepEqual(s1.messages["chan-1"].map((m) => m.id), ["srv-2"]);
  assert.deepEqual(s1.threadMessages["srv-2"].map((m) => m.id), ["local-2"]);
  const s2 = reducer(s1, { kind: "message_send_refused", clientMsgID: "cm-2" });
  assert.deepEqual(s2.threadMessages["srv-2"], []);
  const s3 = reducer(s2, { kind: "message_send_refused", clientMsgID: "unknown" });
  assert.deepEqual(s3.messages["chan-1"].map((m) => m.id), ["srv-2"]);
});
