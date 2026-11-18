// 140-2: the surface of a call engine that the voice session uses.
//
// The web engine is VoiceCall (call.ts). Phase 140 adds a native engine for
// the iOS app behind the same surface, so session.ts does not need to know
// which engine runs the call.

import type { Frame } from "../proto";
import type { CallParkedMedia, ScreenShareMode, VoiceDiagnostics } from "./call";
import type { DevicePrefs } from "./device-prefs";
import type { MicPrefs } from "./mic-prefs";
import type { NetPrefs } from "./net-prefs";

/** CallEngine is one call in one voice room, as the voice session drives it. */
export interface CallEngine {
  readonly isJoined: boolean;
  readonly relayOnly: boolean;
  readonly isSharingScreen: boolean;
  readonly shareMode: ScreenShareMode;
  readonly joinedWithVideo: boolean;

  join(): Promise<void>;
  leave(): Promise<void>;
  detachMedia(): CallParkedMedia | null;
  handleFrame(f: Frame): void;

  setMuted(muted: boolean): void;
  setAudioState(muted: boolean, deafened: boolean): void;
  setKeyHeld(held: boolean): void;
  micLevel(): number | null;
  setVideoEnabled(on: boolean): boolean;
  enableCameraMidCall(): Promise<boolean>;

  applyMicPrefs(next: MicPrefs): Promise<void>;
  applyDevicePrefs(next: DevicePrefs): Promise<void>;
  applyNetPrefs(next: NetPrefs): void;

  startScreenShare(): Promise<boolean>;
  stopScreenShare(): Promise<void>;
  setScreenShareMode(mode: ScreenShareMode): void;

  diagnostics(): Promise<VoiceDiagnostics>;

  /** 140-3a: the loudspeaker (true) or the earpiece (false). Only an engine that reports onAudioRoute has it. */
  setSpeaker?(on: boolean): void;
}
