// 152-2: the personas. A persona is the silhouette that other people see on
// your call tile while your camera is off.
//
// The list has the same names in the same order as the server allowlist
// (internal/auth/persona_http.go, Personas), without the "" at its start.
// The server stores "" for the default persona. This side draws "" and any
// name it does not know as the default.

import { PERSONA_PATHS } from "./persona-paths";

export type Persona =
  | "agent-male"
  | "agent-female"
  | "agent-cat"
  | "agent-trex"
  | "agent-triceratops"
  | "indy-male"
  | "indy-female"
  | "indy-cat"
  | "investigator-male"
  | "investigator-female"
  | "hacker-male"
  | "hacker-female"
  | "space-officer-male"
  | "space-officer-female";

export const DEFAULT_PERSONA: Persona = "agent-male";

export const PERSONAS: { value: Persona; label: string }[] = [
  { value: "agent-male", label: "agent" },
  { value: "agent-female", label: "agent, female" },
  { value: "agent-cat", label: "agent cat" },
  { value: "agent-trex", label: "agent t-rex" },
  { value: "agent-triceratops", label: "agent triceratops" },
  { value: "indy-male", label: "explorer" },
  { value: "indy-female", label: "explorer, female" },
  { value: "indy-cat", label: "explorer cat" },
  { value: "investigator-male", label: "investigator" },
  { value: "investigator-female", label: "investigator, female" },
  { value: "hacker-male", label: "hacker" },
  { value: "hacker-female", label: "hacker, female" },
  { value: "space-officer-male", label: "space officer" },
  { value: "space-officer-female", label: "space officer, female" },
];

/** normalizePersona maps anything to a persona this bundle can draw. */
export function normalizePersona(v: unknown): Persona {
  if (typeof v !== "string") return DEFAULT_PERSONA;
  return PERSONAS.some((p) => p.value === v) ? (v as Persona) : DEFAULT_PERSONA;
}

/** personaPath returns the SVG path data of a persona. */
export function personaPath(v: unknown): string {
  return PERSONA_PATHS[normalizePersona(v)];
}
