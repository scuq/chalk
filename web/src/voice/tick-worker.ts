/// <reference lib="webworker" />
// chalk-web -- the clock of the camera pump, in a worker (151-6b).
//
// A hidden page throttles its own timers, and a worker does not. The page
// posts the interval in milliseconds, and the worker posts a message for each
// tick. A new interval replaces the old one. A value that is not a positive
// finite number stops the clock. ticker.ts is the page side.

declare const self: DedicatedWorkerGlobalScope;
export {};

let timer: ReturnType<typeof setInterval> | undefined;

self.onmessage = (event: MessageEvent<unknown>) => {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
  const ms = event.data;
  if (typeof ms === "number" && Number.isFinite(ms) && ms > 0) {
    timer = setInterval(() => self.postMessage(0), ms);
  }
};
