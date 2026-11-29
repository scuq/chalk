// Reconnect policy for WSClient.onClose. The regression this pins down:
// the server used to close ping timeouts with 1008 (policy violation),
// which the client treats as permanent -- one congested moment during a
// video call and the tab stayed dead until a manual refresh. Ping
// timeouts now arrive as app code 4008 and must schedule a reconnect;
// genuine policy violations (1008) and protocol errors (1002) must not.
// The tests at the end cover the resume checks of 135-6: the connect
// timeout and nudge().

import test from "node:test";
import assert from "node:assert/strict";

import { SUBPROTOCOL, TypeWelcome } from "./proto";

// ---- browser-global mocks ------------------------------------------

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  protocol = SUBPROTOCOL; // as if the server negotiated it
  binaryType = "blob";
  sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;

  constructor(url: string, _protocols?: string[]) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  send(data: string | ArrayBuffer): void {
    if (typeof data === "string") this.sent.push(data);
  }
  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
  }
}

interface ScheduledTimer {
  id: number;
  fn: () => void;
  delay: number;
}

let scheduled: ScheduledTimer[] = [];
let nextTimerID = 0;

// WSClient only touches window.setTimeout/clearTimeout and the WebSocket
// constructor; stub exactly those. The scheduled list holds the live
// timers: setTimeout adds one, and clearTimeout removes it.
(globalThis as { window?: unknown }).window = {
  setTimeout: (fn: () => void, delay: number) => {
    const id = ++nextTimerID;
    scheduled.push({ id, fn, delay });
    return id;
  },
  clearTimeout: (id: number) => {
    scheduled = scheduled.filter((t) => t.id !== id);
  },
  location: { origin: "http://test" },
};
(globalThis as { WebSocket?: unknown }).WebSocket = FakeWebSocket;

// Import after the globals exist -- ws-client captures nothing at module
// scope, but keeping the order explicit costs nothing.
const { WSClient } = await import("./ws-client");

type StateEvent = { state: string; detail?: string };

function newClient(states: StateEvent[]) {
  return new WSClient({
    url: "ws://test/ws",
    deviceId: "11111111-1111-4111-8111-111111111111",
    deviceType: "desktop",
    onState: (state, detail) => states.push({ state, detail }),
    onWelcome: () => {},
    onFrame: () => {},
    logger: { log: () => {}, warn: () => {} },
    loadPin: async () => null,
  });
}

// Drive a fresh client to the "open" state: connect, run the 83-6 inner
// handshake (dev-stack path: no server key -> inner_unavailable -> plaintext),
// then welcome. Async because the client mints an X25519 ephemeral before
// sending inner_hello.
async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
async function openClient(states: StateEvent[]) {
  const client = newClient(states);
  client.start();
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  ws.onopen!();
  await flush(); // inner_hello is sent
  ws.onmessage!({ data: JSON.stringify({ type: "inner_unavailable" }) });
  await flush(); // plaintext hello is sent
  ws.onmessage!({
    data: JSON.stringify({ type: TypeWelcome, payload: { user_id: "u", device_id: "d", handle: "h", channels: [] } }),
  });
  await flush();
  assert.equal(client.isOpen(), true);
  return { client, ws };
}

function reset() {
  scheduled = [];
  FakeWebSocket.instances = [];
}

// ---- the policy ----------------------------------------------------

test("ping timeout (4008) schedules a reconnect", async () => {
  reset();
  const states: StateEvent[] = [];
  const { ws } = await openClient(states);

  ws.onclose!({ code: 4008, reason: "ping timeout" });

  assert.equal(scheduled.length, 1, "expected a reconnect timer");
  // A drop from "open" resets backoff so recovery is fast.
  assert.equal(scheduled[0].delay, 250);
  assert.equal(states[states.length - 1].state, "closed");

  // Firing the timer dials a fresh socket.
  const before = FakeWebSocket.instances.length;
  scheduled[0].fn();
  assert.equal(FakeWebSocket.instances.length, before + 1);
});

test("policy violation (1008) stops for good", async () => {
  reset();
  const states: StateEvent[] = [];
  const { ws } = await openClient(states);

  ws.onclose!({ code: 1008, reason: "session expired" });

  assert.equal(scheduled.length, 0, "must not reconnect on 1008");
  const last = states[states.length - 1];
  assert.equal(last.state, "error");
  assert.match(last.detail ?? "", /session expired/);
});

test("protocol error (1002) stops for good", async () => {
  reset();
  const states: StateEvent[] = [];
  const { ws } = await openClient(states);

  ws.onclose!({ code: 1002, reason: "" });

  assert.equal(scheduled.length, 0, "must not reconnect on 1002");
  assert.equal(states[states.length - 1].state, "error");
});

test("abnormal closure (1006) schedules a reconnect", async () => {
  reset();
  const states: StateEvent[] = [];
  const { ws } = await openClient(states);

  ws.onclose!({ code: 1006, reason: "" });

  assert.equal(scheduled.length, 1, "expected a reconnect timer");
  assert.equal(states[states.length - 1].state, "closed");
});

// ---- 83-6 third audit: inbound frames are serialized -----------------

test("a burst of sealed frames opens in order on one chain (no false counter violation)", async () => {
  reset();
  const states: StateEvent[] = [];
  const client = newClient(states);
  const dispatched: string[] = [];
  (client as unknown as { opts: { onFrame: (f: unknown) => void } }).opts.onFrame =
    (f: unknown) => dispatched.push((f as { type: string }).type);
  // drive THIS client to open (the shared openClient helper builds its own)
  client.start();
  {
    const w = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    w.onopen!();
    await flush();
    w.onmessage!({ data: JSON.stringify({ type: "inner_unavailable" }) });
    await flush();
    w.onmessage!({
      data: JSON.stringify({ type: TypeWelcome, payload: { user_id: "u", device_id: "d", handle: "h", channels: [] } }),
    });
    await flush();
    assert.equal(client.isOpen(), true);
  }
  // Inject a fake session whose first open is SLOW: without the recv chain,
  // frame 2's counter check would run during frame 1's await and read a
  // correct counter as out-of-order.
  let ctr = 0n;
  const session = {
    open: async (frame: Uint8Array) => {
      const n = new DataView(frame.buffer, frame.byteOffset, 8).getBigUint64(0);
      if (n !== ctr + 1n) throw new Error("innerchan: repeated or out-of-order counter");
      if (n === 1n) await new Promise((r) => setTimeout(r, 30)); // slow first open
      ctr = n;
      return new TextEncoder().encode(JSON.stringify({ type: `burst-${n}` }));
    },
  };
  (client as unknown as { session: unknown }).session = session;
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  const frame = (n: number) => {
    const b = new Uint8Array(9);
    new DataView(b.buffer).setBigUint64(0, BigInt(n));
    return b.buffer;
  };
  // two binary frames delivered back-to-back, synchronously
  ws.onmessage!({ data: frame(1) } as unknown as { data: string });
  ws.onmessage!({ data: frame(2) } as unknown as { data: string });
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual(dispatched.filter((t) => t.startsWith("burst-")), ["burst-1", "burst-2"]);
  assert.equal(client.isOpen(), true, "no hard fail from a false counter violation");
});

// ---- 83-9: the sealed-status getter ---------------------------------

test("isSealed reflects the inner channel, not just being open", async () => {
  reset();
  const states: StateEvent[] = [];
  const { client } = await openClient(states); // dev path: inner_unavailable -> plaintext
  assert.equal(client.isOpen(), true);
  assert.equal(client.isSealed(), false, "a plaintext session is open but not sealed");
  // with a session present (as after a real inner_ack), sealed reads true
  (client as unknown as { session: unknown }).session = { open: async () => new Uint8Array() };
  assert.equal(client.isSealed(), true);
  client.stop();
  assert.equal(client.isSealed(), false, "not sealed when not open");
});

// ---- 135-6: resume from the background -------------------------------

test("a dial still not open after 5 s is given up and dialed again", async () => {
  reset();
  const states: StateEvent[] = [];
  const client = newClient(states);
  client.start();
  const stuck = FakeWebSocket.instances[0];
  const timer = scheduled.find((t) => t.delay === 5000);
  assert.ok(timer, "expected a connect timer");
  timer.fn();
  assert.ok(stuck.closed, "the stuck socket is closed");
  assert.equal(stuck.onclose, null, "its late close event is ignored");
  assert.equal(FakeWebSocket.instances.length, 2, "a new dial starts at once");
});

test("a welcome clears the connect timer", async () => {
  reset();
  await openClient([]);
  assert.equal(scheduled.filter((t) => t.delay === 5000).length, 0);
});

test("nudge skips the backoff wait and dials at once", async () => {
  reset();
  const states: StateEvent[] = [];
  const { client, ws } = await openClient(states);
  ws.onclose!({ code: 1006, reason: "" });
  assert.equal(scheduled.filter((t) => t.delay === 250).length, 1);
  const before = FakeWebSocket.instances.length;
  client.nudge();
  assert.equal(FakeWebSocket.instances.length, before + 1);
  assert.equal(scheduled.filter((t) => t.delay === 250).length, 0, "the backoff timer is gone");
});

test("on an open socket nudge sends a ping, and an answer keeps the socket", async () => {
  reset();
  const { client, ws } = await openClient([]);
  client.nudge();
  const ping = JSON.parse(ws.sent[ws.sent.length - 1]);
  assert.equal(ping.type, "ping");
  ws.onmessage!({ data: JSON.stringify({ type: "pong", ref: ping.ref }) });
  await flush();
  assert.equal(scheduled.filter((t) => t.delay === 3000).length, 0, "the probe timer is cleared");
  assert.equal(client.isOpen(), true);
  assert.equal(ws.closed, null);
});

test("an error answer to the ping also proves the socket", async () => {
  reset();
  const { client, ws } = await openClient([]);
  client.nudge();
  const ping = JSON.parse(ws.sent[ws.sent.length - 1]);
  ws.onmessage!({ data: JSON.stringify({ type: "error", ref: ping.ref, payload: { code: "unknown_type" } }) });
  await flush();
  assert.equal(client.isOpen(), true);
});

test("no answer to the ping within 3 s gives the socket up and dials again", async () => {
  reset();
  const states: StateEvent[] = [];
  const { client, ws } = await openClient(states);
  client.nudge();
  const probe = scheduled.find((t) => t.delay === 3000);
  assert.ok(probe, "expected a probe timer");
  probe.fn();
  assert.ok(ws.closed, "the silent socket is closed");
  assert.equal(states[states.length - 1].state, "connecting");
  assert.equal(FakeWebSocket.instances.length, 2);
});

test("a second nudge while a ping waits sends no second ping", async () => {
  reset();
  const { client, ws } = await openClient([]);
  client.nudge();
  client.nudge();
  assert.equal(ws.sent.filter((d) => JSON.parse(d).type === "ping").length, 1);
});

test("a refused device id is reported once, and other policy violations are not", async () => {
  for (const [code, reason, want] of [
    [1008, "device unavailable", 1],
    [1008, "session expired", 0],
    [1006, "device unavailable", 0],
  ] as const) {
    reset();
    const { client, ws } = await openClient([]);
    let refused = 0;
    (client as unknown as { opts: { onDeviceRefused: () => void } }).opts.onDeviceRefused = () => refused++;
    ws.onclose!({ code, reason });
    assert.equal(refused, want, `${code} ${reason}`);
  }
});

// ---- 140-9b: a late answer belongs to the socket that it came from ----

async function lateAck(finish: () => Promise<unknown>, abandonFirst: boolean) {
  reset();
  const states: StateEvent[] = [];
  const client = newClient(states);
  client.start();
  const first = FakeWebSocket.instances[0];
  first.onopen!();
  await flush();
  const inner = client as unknown as { handshake: unknown; session: unknown; stopped: boolean; abandon: (r: string) => void };
  let release = () => {};
  const wait = new Promise<void>((r) => (release = r));
  inner.handshake = { finish: () => wait.then(finish) };
  first.onmessage!({ data: JSON.stringify({ type: "inner_ack", payload: { server_eph_pub: "AA==", server_ed25519_pub: "AA==", sig: "AA==" } }) });
  await new Promise((r) => setTimeout(r, 20));
  if (abandonFirst) {
    inner.abandon("connect timed out");
    FakeWebSocket.instances[1].onopen!();
    await new Promise((r) => setTimeout(r, 20));
  }
  const second = inner.handshake;
  release();
  await new Promise((r) => setTimeout(r, 20));
  return { inner, states, second };
}

test("a signature that does not verify stops the client", async () => {
  const { inner, states } = await lateAck(() => Promise.reject(new Error("bad")), false);
  assert.equal(inner.stopped, true);
  assert.equal(states[states.length - 1].detail, "server signature did not verify");
});

test("a late answer of an abandoned socket neither stops the next one nor takes its handshake", async () => {
  for (const finish of [() => Promise.reject(new Error("bad")), () => Promise.resolve({})]) {
    const { inner, states, second } = await lateAck(finish, true);
    assert.equal(inner.stopped, false);
    assert.notEqual(states[states.length - 1].state, "error");
    assert.equal(inner.session, null, "the session of the old socket is not used");
    assert.ok(second);
    assert.equal(inner.handshake, second, "the handshake of the new socket stays");
  }
});

// ---- 142-6: a pin that cannot be read is not a first contact ----------

const SERVER_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));

async function dial(
  frame: "inner_ack" | "inner_unavailable",
  loadPin: () => Promise<Uint8Array | null>,
  savePin: () => Promise<unknown> = async () => {},
) {
  reset();
  const states: StateEvent[] = [];
  const client = newClient(states);
  const inner = client as unknown as {
    opts: Record<string, unknown>;
    handshake: unknown;
    session: unknown;
    stopped: boolean;
    writeFrame: (f: { type: string }) => void;
  };
  inner.opts.loadPin = loadPin;
  inner.opts.savePin = savePin;
  const sent: string[] = [];
  inner.writeFrame = (f) => void sent.push(f.type);
  client.start();
  const ws = FakeWebSocket.instances[0];
  ws.onopen!();
  await flush();
  inner.handshake = { finish: async () => ({}) };
  const payload = { server_eph_pub: "AA==", server_ed25519_pub: SERVER_KEY, sig: "AA==" };
  ws.onmessage!({ data: JSON.stringify(frame === "inner_ack" ? { type: frame, payload } : { type: frame }) });
  await new Promise((r) => setTimeout(r, 20));
  return { inner, states, sent, ws, dials: scheduled.filter((t) => t.delay === 250).length };
}

const gone = () => Promise.reject(new Error("storage gone"));

test("a pin that cannot be read ends the dial before the hello, and dials again", async () => {
  for (const frame of ["inner_ack", "inner_unavailable"] as const) {
    let saved = 0;
    const r = await dial(frame, gone, async () => saved++);
    assert.deepEqual(r.sent, [], `${frame}: no hello`);
    assert.equal(saved, 0, `${frame}: no key is stored`);
    assert.equal(r.inner.session, null);
    assert.equal(r.ws.closed?.code, 4000);
    assert.equal(r.inner.stopped, false, "it dials again");
    assert.equal(r.dials, 1);
    assert.equal(r.states[r.states.length - 1].detail, "the stored server key cannot be read");
  }
});

test("a read that finds nothing is a first contact: the key is stored, then the hello goes out", async () => {
  const order: string[] = [];
  const r = await dial("inner_ack", async () => null, async () => void order.push(`saved`));
  assert.deepEqual([order, r.sent], [["saved"], ["hello"]]);
});

test("a first contact whose key cannot be stored does not go on", async () => {
  const r = await dial("inner_ack", async () => null, gone);
  assert.deepEqual([r.sent, r.ws.closed?.code, r.inner.stopped, r.dials], [[], 4000, false, 1]);
});

test("a known pin needs no write", async () => {
  let saved = 0;
  const r = await dial("inner_ack", async () => new Uint8Array(32).fill(9), async () => saved++);
  assert.deepEqual([r.sent, saved], [["hello"], 0]);
});
