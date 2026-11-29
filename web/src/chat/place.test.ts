import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearPlace, findPlace, loadPlace, parsePlace, PLACE_KEY, PLACE_MAX_AGE_MS, placeOpens, savePlace, type Place,
} from "./place";

const NOW = 1_800_000_000_000;
const good: Place = { userID: "u1", channelID: "c1", seq: 7, offset: -12.5, atBottom: false, at: NOW };

function withStorage(storage: unknown, fn: () => void) {
  const g = globalThis as { window?: unknown };
  const before = g.window;
  g.window = { localStorage: storage };
  try {
    fn();
  } finally {
    g.window = before;
  }
}

test("143-2: a place survives the JSON round trip", () => {
  assert.deepEqual(parsePlace(JSON.parse(JSON.stringify(good)), "u1", NOW), good);
});

test("143-2: a place of another user is not read", () => {
  assert.equal(parsePlace(good, "u2", NOW), null);
  assert.equal(parsePlace({ ...good, userID: "" }, "", NOW), null);
});

test("143-2: a place ends after 24 hours", () => {
  assert.ok(parsePlace(good, "u1", NOW + PLACE_MAX_AGE_MS));
  assert.equal(parsePlace(good, "u1", NOW + PLACE_MAX_AGE_MS + 1), null);
});

test("143-2: a place from far in the future is not read, small clock steps are", () => {
  assert.ok(parsePlace(good, "u1", NOW - 60_000));
  assert.equal(parsePlace(good, "u1", NOW - 60_001), null);
});

test("143-2: a bad shape is not read", () => {
  for (const bad of [
    null, 3, "x", [], {},
    { ...good, channelID: "" }, { ...good, channelID: 4 },
    { ...good, seq: -1 }, { ...good, seq: 1.5 }, { ...good, seq: "7" }, { ...good, seq: 0 },
    { ...good, offset: NaN }, { ...good, offset: null },
    { ...good, atBottom: 1 }, { ...good, at: "now" }, { ...good, at: Infinity },
  ]) {
    assert.equal(parsePlace(bad, "u1", NOW), null, JSON.stringify(bad));
  }
  assert.ok(parsePlace({ ...good, seq: 0, atBottom: true }, "u1", NOW));
});

test("143-2: only the known fields come back", () => {
  assert.deepEqual(parsePlace({ ...good, text: "secret" }, "u1", NOW), good);
});

test("143-2: save, load, and clear use one key", () => {
  const map = new Map<string, string>();
  withStorage(
    {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
      removeItem: (k: string) => map.delete(k),
    },
    () => {
      savePlace(good);
      assert.deepEqual([...map.keys()], [PLACE_KEY]);
      assert.deepEqual(loadPlace("u1", NOW), good);
      assert.equal(loadPlace("u2", NOW), null);
      map.set(PLACE_KEY, "{");
      assert.equal(loadPlace("u1", NOW), null);
      clearPlace();
      assert.equal(map.size, 0);
    },
  );
});

test("143-2: refused storage is not an error", () => {
  const refuse = () => {
    throw new Error("refused");
  };
  withStorage({ getItem: refuse, setItem: refuse, removeItem: refuse }, () => {
    savePlace(good);
    clearPlace();
    assert.equal(loadPlace("u1", NOW), null);
  });
});

test("143-2: a restore opens text channels only", () => {
  assert.equal(placeOpens(undefined), false);
  assert.equal(placeOpens({ channelType: "voice" }), false);
  assert.equal(placeOpens({ channelType: "text" }), true);
});

const rows = [5, 6, 9].map((seq) => ({ id: `m${seq}`, seq }));

test("143-2: findPlace finds the row, or the row after a deleted one", () => {
  assert.deepEqual(findPlace(rows, 6, 5, false, true), { kind: "row", id: "m6" });
  assert.deepEqual(findPlace(rows, 7, 5, false, true), { kind: "row", id: "m9" });
});

test("143-2: findPlace waits for older pages up to the limit", () => {
  assert.deepEqual(findPlace(rows, 2, 5, false, true), { kind: "wait" });
  assert.deepEqual(findPlace(rows, 2, 5, false, false), { kind: "gone" });
  assert.deepEqual(findPlace([], 2, null, false, true), { kind: "wait" });
});

test("143-2: findPlace gives up if no row is left", () => {
  assert.deepEqual(findPlace(rows, 12, 5, false, true), { kind: "gone" });
  assert.deepEqual(findPlace([], 2, null, true, true), { kind: "gone" });
});

test("143-2: a local echo has no place", () => {
  assert.deepEqual(findPlace([{ id: "e", seq: 0 }], 5, 4, false, true), { kind: "gone" });
});
