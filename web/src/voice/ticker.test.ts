import test from "node:test";
import assert from "node:assert/strict";

import { startTicker, type TickerDeps } from "./ticker";

class FakeWorker {
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  postMessage(message: unknown): void {
    this.posted.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  tick(): void {
    this.onmessage?.({ data: 0 } as MessageEvent);
  }
}

function deps(over: Partial<TickerDeps> = {}) {
  const workers: FakeWorker[] = [];
  const intervals = new Map<number, () => void>();
  let next = 1;
  const d: TickerDeps = {
    workerUrl: "/tick-ABC.js",
    makeWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    setInterval: (fn) => {
      intervals.set(next, fn);
      return next++;
    },
    clearInterval: (id) => {
      intervals.delete(id);
    },
    ...over,
  };
  return { d, workers, intervals };
}

test("the worker sets the pace and each message is a tick", () => {
  const { d, workers, intervals } = deps();
  let ticks = 0;
  const t = startTicker(33, () => ticks++, d);
  assert.deepEqual(workers[0].posted, [33]);
  assert.equal(intervals.size, 0);
  workers[0].tick();
  workers[0].tick();
  assert.equal(ticks, 2);
  t.stop();
  assert.equal(workers[0].terminated, true);
  workers[0].tick();
  assert.equal(ticks, 2);
});

test("no worker URL falls back to a page interval", () => {
  const { d, workers, intervals } = deps({ workerUrl: null });
  let ticks = 0;
  const t = startTicker(33, () => ticks++, d);
  assert.equal(workers.length, 0);
  assert.equal(intervals.size, 1);
  [...intervals.values()][0]();
  assert.equal(ticks, 1);
  t.stop();
  assert.equal(intervals.size, 0);
});

test("a worker that cannot start falls back to a page interval", () => {
  const { d, intervals } = deps({
    makeWorker: () => {
      throw new Error("refused by CSP");
    },
  });
  startTicker(33, () => {}, d);
  assert.equal(intervals.size, 1);
});

test("a worker that fails later is replaced by a page interval once", () => {
  const { d, workers, intervals } = deps();
  let ticks = 0;
  startTicker(33, () => ticks++, d);
  workers[0].onerror?.(new Event("error"));
  workers[0].onerror?.(new Event("error"));
  assert.equal(workers[0].terminated, true);
  assert.equal(intervals.size, 1);
  workers[0].tick();
  assert.equal(ticks, 0);
});

test("stop after the fallback leaves nothing running", () => {
  const { d, workers, intervals } = deps();
  const t = startTicker(33, () => {}, d);
  workers[0].onerror?.(new Event("error"));
  t.stop();
  assert.equal(intervals.size, 0);
});
