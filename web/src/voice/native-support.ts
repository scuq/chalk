// 140-9a: the one decision if calls run in the app or in the page.
//
// The engine, the call screen and the settings must agree. A call of the web
// engine under the native call screen would have no pictures. So the page asks
// the app one time, and everything reads the same answer.

import { useEffect, useState } from "preact/hooks";
import { CALL_VIEW_VERSION } from "./call-view";
import { NATIVE_CALL_VERSION, NativeCallBridge, nativeCallHandler } from "./native-bridge";
import { nativeViewHandler } from "./native-view";

/** The app answers at once. An app that does not answer in this time gets web calls. */
export const HELLO_MS = 3000;

interface ReplyHandler {
  postMessage(msg: unknown): Promise<unknown>;
}

/** askApp reports whether the app and this page fit together for native calls. It never rejects. */
export async function askApp(
  call: ReplyHandler | null,
  view: ReplyHandler | null,
  timeoutMs = HELLO_MS,
): Promise<{ native: boolean; why: string; parked?: boolean; crashed?: boolean }> {
  // The engine without the screen would show no pictures, and the screen without the engine no call.
  if (!call || !view) return { native: false, why: call || view ? "the app has only one of the two handlers" : "" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const hello = await Promise.race([
      new NativeCallBridge(call).hello(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("no answer")), timeoutMs);
      }),
    ]);
    if (hello.v !== NATIVE_CALL_VERSION) return { native: false, why: `engine version ${hello.v}` };
    if (hello.view !== CALL_VIEW_VERSION) return { native: false, why: `screen version ${hello.view}` };
    return { native: true, why: "", ...(hello.parked ? { parked: true } : {}), ...(hello.crashed ? { crashed: true } : {}) };
  } catch (err) {
    return { native: false, why: String(err) };
  } finally {
    clearTimeout(timer);
  }
}

let answer: Promise<boolean> | null = null;
let known: boolean | null = null;
/** Why the app has no native calls, for the diagnostics. Empty in a browser and while they work. */
export let nativeRefusal = "";
/** 140-9b: the app holds the audio of a call whose page went away, for example in a crash. */
export let nativeAudioWaits = false;
/** 140-9b: the page before this one crashed. */
export let nativePageCrashed = false;

/** nativeCalls resolves to whether calls run in the app. The app is asked one time for each page load. */
export function nativeCalls(): Promise<boolean> {
  answer ??= askApp(nativeCallHandler(), nativeViewHandler()).then(({ native, why, parked, crashed }) => {
    known = native;
    nativeAudioWaits = parked === true;
    nativePageCrashed = crashed === true;
    nativeRefusal = why;
    if (why) console.warn(`native calls: ${why}, calls run in the page`);
    return native;
  });
  return answer;
}

/** useNativeCalls returns the answer of nativeCalls, and false until it is there. */
export function useNativeCalls(): boolean {
  const [on, setOn] = useState(known === true);
  useEffect(() => {
    let alive = true;
    void nativeCalls().then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}
