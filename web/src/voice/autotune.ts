// 159-2: auto tune. A pure function that places the two voice-gate marks from
// the level samples of two steps: a quiet step (the room alone) and a speech
// step (the user talks).
//
// The marks are set once, when the user presses the button, and then they stay
// fixed. A threshold that adapts all the time was rejected: the marks would no
// longer mean a fixed value, and the floor would drift like automatic gain
// control (see the 44-8 note in mic-prefs.ts).
//
// All levels in this file are linear RMS in, and decibels (dB) inside.

import { METER_FLOOR_DB, rmsToDb } from "./meter-scale";

/** 159-2: how long the quiet step lasts, in ms. */
export const TUNE_QUIET_MS = 3000;
/** 159-2: how long the speech step lasts, in ms. */
export const TUNE_SPEECH_MS = 4000;

/**
 * 159-2: the smallest gap between voice and room, in dB, that auto tune
 * accepts. A smaller gap leaves no room for two marks, so the result is
 * "too-close".
 */
export const MIN_GAP_DB = 10;
// The speech mark sits this fraction of the way from the room to the voice.
const OPEN_FRACTION = 0.6;
// The silence mark sits this far below the speech mark, but not closer to the
// room than CLOSE_ABOVE_NOISE_DB.
const CLOSE_BELOW_OPEN_DB = 6;
const CLOSE_ABOVE_NOISE_DB = 3;
// A speech sample counts as voice only when it is this far above the room.
const VOICE_ABOVE_NOISE_DB = 3;
// At least this fraction of the speech samples must count as voice.
const MIN_VOICED_FRACTION = 0.1;

/**
 * A GateSuggestion is the result of [suggestGate]. If ok is true, vadOpen and
 * vadClose are linear RMS marks in the range 0 to 1. If ok is false, error
 * says why: "no-signal" (too few speech samples rose above the room) or
 * "too-close" (voice minus room is less than [MIN_GAP_DB]). In both cases
 * noiseDb and voiceDb hold the measured levels in dB, for the message to the
 * user.
 */
export type GateSuggestion =
  | { ok: true; vadOpen: number; vadClose: number; noiseDb: number; voiceDb: number }
  | { ok: false; error: "no-signal" | "too-close"; noiseDb: number; voiceDb: number };

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return METER_FLOOR_DB;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

function dbToRms(db: number): number {
  return db <= METER_FLOOR_DB ? 0 : Math.pow(10, db / 20);
}

/**
 * suggestGate places the two gate marks from the per-frame RMS samples of the
 * quiet step and the speech step.
 *
 * The room level is the 95th percentile of the quiet samples. This is the
 * loud end, so a neighbor who talks during the quiet step raises the floor.
 * The voice level is the median of the speech samples that are at least 3 dB
 * above the room. The speech mark is 60 percent of the way from the room to
 * the voice, in dB. The silence mark is 6 dB below it, but at least 3 dB above
 * the room and never above the speech mark.
 */
export function suggestGate(quiet: number[], speech: number[]): GateSuggestion {
  const noiseDb = quantile(quiet.map(rmsToDb).sort((a, b) => a - b), 0.95);
  const all = speech.map(rmsToDb);
  const voiced = all.filter((db) => db >= noiseDb + VOICE_ABOVE_NOISE_DB).sort((a, b) => a - b);
  const voiceDb = quantile(voiced, 0.5);

  if (all.length === 0 || voiced.length < Math.max(1, all.length * MIN_VOICED_FRACTION)) {
    return { ok: false, error: "no-signal", noiseDb, voiceDb: quantile(all.sort((a, b) => a - b), 0.5) };
  }
  if (voiceDb - noiseDb < MIN_GAP_DB) {
    return { ok: false, error: "too-close", noiseDb, voiceDb };
  }
  const openDb = noiseDb + OPEN_FRACTION * (voiceDb - noiseDb);
  const closeDb = Math.max(openDb - CLOSE_BELOW_OPEN_DB, noiseDb + CLOSE_ABOVE_NOISE_DB);
  return {
    ok: true,
    vadOpen: dbToRms(openDb),
    vadClose: Math.min(dbToRms(openDb), dbToRms(closeDb)),
    noiseDb,
    voiceDb,
  };
}
