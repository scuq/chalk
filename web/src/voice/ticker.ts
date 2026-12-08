// chalk-web -- a repeating clock that a hidden page does not slow down (151-6b).
//
// A hidden page throttles window.setInterval to about one call each second.
// A dedicated worker has its own timers, and the throttle does not reach them.
// startTicker runs the clock in the worker (tick-worker.ts) and posts a
// message to the page for each tick. If the worker is not available, it falls
// back to window.setInterval.

// build.mjs compiles the URL of the worker file into the bundle. The constant
// is not defined in tests, and then startTicker uses window.setInterval.
declare const __TICK_WORKER_URL__: string | undefined;

/** A running clock. */
export interface Ticker {
  /** Stops the clock. A second call does nothing. No tick arrives after it. */
  stop(): void;
}

interface WorkerLike {
  stop(): void;
}

interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
}

/** The parts of the browser that startTicker uses. Tests replace them. */
export interface TickerDeps {
  /** URL of the worker file. null means that there is no worker. */
  workerUrl: string | null;
  makeWorker: (url: string) => WorkerLike;
  setInterval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
}

function defaultDeps(): TickerDeps {
  return {
    workerUrl: typeof __TICK_WORKER_URL__ === "string" ? __TICK_WORKER_URL__ : null,
    makeWorker: (url) => new Worker(url) as unknown as WorkerLike,
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (id) => window.clearInterval(id),
  };
}

/**
 * Calls onTick every intervalMs milliseconds until stop is called.
 *
 * The clock runs in a worker. The fallback is window.setInterval, which a
 * hidden page throttles. The fallback starts in these cases:
 *
 *   - deps.workerUrl is null
 *   - deps.makeWorker throws
 *   - the worker reports an error
 *
 * After stop, onTick is not called again.
 */
export function startTicker(intervalMs: number, onTick: () => void, deps: TickerDeps = defaultDeps()): Ticker {
  let stopped = false;
  let worker: WorkerLike | null = null;
  let interval: number | null = null;

  const fallback = () => {
    worker?.terminate();
    worker = null;
    if (!stopped && interval === null) interval = deps.setInterval(onTick, intervalMs);
  };

  if (deps.workerUrl) {
    try {
      const w = deps.makeWorker(deps.workerUrl);
      worker = w;
      w.onmessage = () => {
        if (!stopped && worker === w) onTick();
      };
      w.onerror = () => {
        if (worker === w) fallback();
      };
      w.postMessage(intervalMs);
    } catch {
      fallback();
    }
  } else {
    fallback();
  }

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      worker?.terminate();
      worker = null;
      if (interval !== null) deps.clearInterval(interval);
      interval = null;
    },
  };
}
