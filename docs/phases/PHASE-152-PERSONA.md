# Phase 152 — persona: a silhouette for your call tile while your camera is off

This phase lets a user choose the silhouette that other people see on their call tile while their camera is off.
There are eight silhouettes. Both slices are built. The phase is not yet released. This document is the plan and the record of the slices.

**Status:** built, two slices (152-1 and 152-2). Not yet released. A visual check by the owner is open.
**Tags:** `#persona` → `tools/where.sh -g persona`

## The problem

Phase 133-17 gave a tile without live video one fixed icon: a figure in a hat, dark glasses, and a coat.
Every person without a camera showed the same figure.
The owner wants each user to choose their own picture for this tile.

## The design

The persona is a public account field, the same as the avatar frame of phase 115 ([PHASE-115-FLAIR.md](PHASE-115-FLAIR.md)).
The server stores a name, and the client draws the silhouette. The server never sees a picture.

### The server (152-1)

- Migration `0068_persona.sql` adds `users.persona TEXT NOT NULL DEFAULT ''` with a CHECK of 24 characters at most.
- `PUT /api/auth/persona` takes `{"persona": "<name>"}`. The allowlist is `Personas` in `internal/auth/persona_http.go`. `""` comes first and means the default persona. The other names are `agent-male`, `agent-female`, `agent-cat`, `agent-trex`, `agent-triceratops`, `indy-male`, `indy-female`, and `indy-cat`.
- For a name outside the list, the server returns `400 bad_persona`. A body that is not the right shape gets `400 bad_json`.
- The field is on `/api/auth/me`, on the user directory, and on the user lookup.
- The store has `UpdatePersona`, `User.Persona`, and `DirectoryUser.Persona`. `userCols`, `scanUserRow`, and the directory query carry the new column at each of the three sites.

### The client (152-2)

- The eight silhouettes are SVG files in `web/src/avatars/personas/`. Each file has one even-odd path on a 128 by 128 viewBox, drawn in `currentColor`.
- The persona files are a design asset. To change one, change the SVG file and run `node tools/render-persona-paths.mjs` from the repo root.
- The tool writes `web/src/avatars/persona-paths.ts` from the files (about 122 KB of generated text). Do not edit that file by hand. The tool refuses a file that is not one even-odd path on a 128 viewBox in `currentColor`. The order of the output follows `PERSONAS` in `personas.ts`.
- A test in `personas.test.ts` fails when `persona-paths.ts` and the SVG files differ.
- `web/src/avatars/personas.ts` holds the list, the labels, `DEFAULT_PERSONA` (`agent-male`), and `normalizePersona`. For `""` or an unknown name, `normalizePersona` returns `agent-male`.
- `web/src/auth/persona-api.ts` has `setPersona`.
- `web/src/auth/display-names.ts` reads the persona from the same directory request as the name and the frame. It has `personaFor` and `usePersona`.
- The directory omits the caller. The caller reads the persona from `/api/auth/me` (`me.persona`) and from the reducer action `me_persona_set`. `App` passes `selfPersona` to `VoiceCallPanel`.
- `ProfilePanel` has a radio picker with the label "camera off" in the identity section. `settings-nav.ts` has the keywords "persona" and "camera off".
- `PersonaIcon` in `VoiceBadges.tsx` replaces the fixed `AudioOnlyIcon` of 133-17. `AudioOnlyFace` in `VoiceCallPanel.tsx` draws the persona of the person on the tile.
- On the call stage, the silhouette fills the tile like a picture from a camera. The face is `position: relative` (the overlay face stays absolute). The icon is absolute, with `left: 0`, `bottom: 0`, a width of 100%, and a height of 92%. `PersonaIcon` sets `preserveAspectRatio="xMidYMax meet"`, so the figure stands on the bottom edge and the label of the tile lies over its shoulders, the same as over video. The icon has no per-tile size. In the picker, the swatch sets the icon back to `position: static` at 52px.
- The picker styles are the `.chalk-profile-persona-*` rules in `theme.css`.

### Decisions by the owner

- The persona shows on the main call stage only. The call rail, the phone call sheet, and the native iOS call screen keep the picture or the letter.
- A changed persona reaches other users on their next directory request (a reload or a reconnect). It does not change live. The avatar frame works the same way.

## Rejected

- Send the persona with the voice state. It needs a `voice_participants` column, new proto fields, and handler changes. It also goes stale during a call, because the value does not change after the user joins.
- Draw the silhouettes with CSS `mask-image` and the SVG files. Inline path data needs no extra request and raises no Content Security Policy question.

## Slices

1. 152-1 (built, server): migration 0068, `PUT /api/auth/persona`, `UpdatePersona`, and the field on `/api/auth/me`, the directory, and the lookup. Tests: `internal/auth/persona_http_test.go` (`TestValidPersona` and `TestPersonaEndToEnd`) and `TestUsersUpdatePersona` in `test/integration/store_phase09b_test.go`.
2. 152-2 (built, client): the SVG files, the tool `tools/render-persona-paths.mjs`, the picker, and the tile. Tests: `web/src/avatars/personas.test.ts`, `web/src/auth/display-names.test.ts`, and `web/src/theme-voice-pane.test.ts`.

## Manual checklist (open)

1. The owner looks at the stage tile of a person with the camera off. Check that the silhouette fills the tile, stands on the bottom edge, and has the label over its shoulders.
2. The owner looks at the picker in the profile settings. Check the eight options, the active option, and the focus ring.
3. With two accounts in one call, one account chooses another persona. The other account sees the change after a reload or a reconnect.
4. On the call rail and the phone call sheet, the tile still shows the picture or the letter.
5. The dev database holds one throwaway user from the first run of `TestUsersUpdatePersona`. Delete it. The test now deletes its own user.
