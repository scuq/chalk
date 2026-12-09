// 152-2: the persona list links the server allowlist to the generated path
// data. For an unknown value, normalizePersona returns the default persona.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { DEFAULT_PERSONA, PERSONAS, normalizePersona, personaPath } from "./personas";
import { PERSONA_PATHS } from "./persona-paths";

test("every persona is unique, fits the column, and has path data", () => {
  const values = PERSONAS.map((p) => p.value);
  assert.equal(new Set(values).size, values.length);
  assert.equal(DEFAULT_PERSONA, "agent-male");
  for (const v of values) {
    assert.ok(v.length <= 24, `${v} is longer than the column allows`);
    assert.match(PERSONA_PATHS[v] ?? "", /^M[0-9.]+ [0-9.]+/, `${v} has no path data`);
  }
  assert.deepEqual(Object.keys(PERSONA_PATHS).sort(), [...values].sort(), "no path data without a persona");
});

test("normalizePersona keeps a known persona and draws anything else as the default", () => {
  for (const { value } of PERSONAS) assert.equal(normalizePersona(value), value);
  for (const junk of ["", "ninja", "AGENT-CAT", null, undefined, 7, {}]) {
    assert.equal(normalizePersona(junk), "agent-male");
  }
  assert.equal(personaPath(""), PERSONA_PATHS["agent-male"]);
  assert.equal(personaPath("indy-cat"), PERSONA_PATHS["indy-cat"]);
});

// Both files hold the same list, written by hand. This test fails when the two lists differ.
test("the server allowlist is \"\" and then the same personas in the same order", () => {
  const go = readFileSync(join(resolve(process.cwd(), ".."), "internal", "auth", "persona_http.go"), "utf8");
  const m = /var Personas = \[\]string\{([^}]*)\}/.exec(go);
  assert.ok(m, "Personas not found in persona_http.go");
  const server = [...m![1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
  assert.deepEqual(server, ["", ...PERSONAS.map((p) => p.value)]);
});

// 152-2: the path data must match the SVG files. A file can have one
// optional <title> element before the path. If this test fails, run
// `node tools/render-persona-paths.mjs` from the repo root.
test("persona-paths.ts matches the SVG files in avatars/personas/", () => {
  const dir = join(resolve(process.cwd(), "src"), "avatars", "personas");
  for (const { value } of PERSONAS) {
    const svg = readFileSync(join(dir, `${value}.svg`), "utf8");
    const m = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 128 128" fill="currentColor">(?:<title>[a-z-]+<\/title>)?<path fill-rule="evenodd" d="([^"]+)"\/><\/svg>\s*$/.exec(svg);
    assert.ok(m, `${value}.svg is not one even-odd path on a 128 viewBox`);
    assert.equal(PERSONA_PATHS[value], m![1], `${value}: persona-paths.ts is stale`);
  }
});
