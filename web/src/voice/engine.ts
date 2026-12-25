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

/** The playback of one person: the voice, and the program audio of a screen share (140-5b). */
export interface EnginePeerAudio {
  muted: boolean;
  volume: number;
  screenMuted?: boolean;
  screenVolume?: number;
}

/** CallEngine is one call in one voice room, as the voice session drives it. */
export interface CallEngine {
  readonly isJoined: boolean;
  readonly relayOnly: boolean;
  readonly isSharingScreen: boolean;
  readonly shareMode: ScreenShareMode;
  readonly joinedWithVideo: boolean;
  /** 140-5c: false for a native engine that cannot send a camera. Absent is true. */
  readonly canCamera?: boolean;
  /** 140-4: only a native engine has it. True if its microphone follows the transmit mode. */
  readonly canGate?: boolean;

  join(): Promise<void>;
  leave(): Promise<void>;
  detachMedia(): CallParkedMedia | null;
  handleFrame(f: Frame): void;

  setMuted(muted: boolean): void;
  setAudioState(muted: boolean, deafened: boolean): void;
  setKeyHeld(held: boolean): void;
  micLevel(): number | null;
  /** 160-1: the name of the captured microphone. An engine that cannot name it omits this method or returns null. */
  micDevice?(): string | null;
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

  /**
   * 140-3b: the playback of each person, keyed by user ID, as one full set.
   * A person not in prefs plays at the default (not muted, volume 1). Only an
   * engine that plays the audio itself has it. The web engine leaves this to
   * the page's audio elements.
   */
  setPeerAudio?(prefs: Record<string, EnginePeerAudio>): void;

  /** 140-3b: plays one sound file while the call runs. Only an engine whose audio silences the page has it. */
  playSound?(url: string, volume: number): void;
}
