---
name: ui-sweep
description: Screenshot or check chalk's UI across themes. Sweep the voice room for clipping with several users. Start a headed demo of the shell, the voice room, or a season scene. Use it when a UI change needs a look in more than one theme. Also use it for a voice layout clipping check, or when asked to demo or tune a season scene.
---

The `ui-sweep` script drives a real browser against the dev stack.
Phase 133 used it to check fifteen themes and the voice room.
It found the bugs that `docs/phases/PHASE-133-POLISH.md` records.

## What it does

The script is `.claude/skills/run-chalk/ui-sweep.mjs`.
It lives beside the other run-chalk scripts, because Node resolves `@playwright/test` from that directory.
Its header comment lists every flag.

1. Registers users through the full signup: ann (the viewer) and bob.
2. Registers more users with `--users=N` (2 to 8).
3. Makes every user a friend of ann.
4. Creates the channels `general`, `random`, and `quiet`, with bob as a member.
5. Has bob post into `general`, so that ann has an unread.
6. Runs the pass that the flags choose.

Flags:

- `--themes=a,b,c` sets the themes for the theme passes. The default is green, light, warmwhite, lcars, and solarized-dark.
- `--sweep-only` stops after the feed pass: every theme on the channel with messages. With `--phone`, it also writes the feed and the chat list at 390 px width.
- With no mode flag, the script also writes the composer shots (empty, typed, in an edit, three themes, phone width). It prints measurements of the header, the channel header, the row heights, and the sidebar width.
- `--voice` starts Chromium with a fake camera and microphone. Ann creates the voice room "lounge" with every friend, and the others join.
- `--voice-only` (with `--voice`) screenshots the voice room and stops.
- `--sweep-voice` (with `--voice`) runs the voice scenario sweep.
- `--groups` also creates six channels in channel groups, and bob posts into one of them. Use it to look at chaos mode with group tags.
- `--headed` opens a visible window signed in as ann and keeps it open.
- `--cycle` (with `--headed`) changes the theme every `--cycle-secs` seconds. The default is 5.
- `--season=<key>` (with `--headed`) starts the season scene demo for that season key. The keys are `neutral`, `late-autumn`, `black-week`, `christmas`, `winterfest`, `new-year`, `spring-bloom`, `green-season`, `midsummer`, `harvest-festival`, and `spooky-season`.
- `--scene=<row name>` (with `--season`) shows only that scene, again and again.
- `--scene-secs=N` sets the seconds for each scene. The default is 30.

The season demo sets a fake date with the Playwright clock. The clock runs at normal speed.
It seeds the visit logs, so that a visit is due at once. After each page load, it skips the first pause.
It loads the page again, up to 25 times, until `data-scene` has the wanted name.
It then shows the scene for `--scene-secs` seconds, with a corner tag. Without `--scene`, it shows the scenes of the key in table order. The keys `neutral`, `christmas`, `new-year`, `winterfest`, and `black-week` read their scene names from the script files in `web/src/season/`.
A visit lasts 45 s to 75 s. A value of `--scene-secs` above 45 can let the visit end before the next load.
The app has no preview API, so the demo only loads the page again until the scene shows.
An unknown key or scene stops the script with exit code 2 and lists the known values.

Each flag also reads as an upper-case environment variable with underscores. For example, `--sweep-voice` is `SWEEP_VOICE=1`.
An unknown flag stops the script with exit code 2 and lists the known flags.

The voice sweep does these steps:

1. Screenshot the cards view in six themes.
2. Screenshot the speaking highlight from bob's view.
3. Send a scratchpad note.
4. Turn on one, two, three, and then all cameras, and then force the tiles grid. Measure each step at 1280x800, 1229x790, 1229x700, and 1440x900.
5. Screenshot a hovered remote tile (`vs-all-cams-hover.png`).
6. Turn bob's camera off and then on. Print the `bob cam off` and `bob cam on` lines, which show `face` or `video` for each remote tile. Screenshot both states (`vs-bob-cam-off.png`, `vs-bob-cam-on.png`).
7. Start a screen share and screenshot it from both views.
8. Screenshot bob's phone view.

Use `--users=5` to cover three or more cameras.

## Run

The dev stack must be up. Use the start line in the `run-chalk` skill.
For the voice flags, add `CHALK_VOICE_ENABLED=true` to that line and run the dev TURN server.
The script needs the stack at `http://localhost:8443`.
To use another dev instance, set `CHALK_SWEEP_BASE`, for example `CHALK_SWEEP_BASE=http://localhost:8445 node .claude/skills/run-chalk/ui-sweep.mjs --voice --sweep-voice --users=2`.

Run the script from the repository root, as a single command.
Do not add `cd`, a pipe, or `rm`. The permission allowlist matches the plain command only.
The script clears its output folder itself.

```bash
node .claude/skills/run-chalk/ui-sweep.mjs --sweep-only --themes=green,light,cyberpunk
node .claude/skills/run-chalk/ui-sweep.mjs --voice --sweep-voice --users=5
node .claude/skills/run-chalk/ui-sweep.mjs --headed --voice --users=5
node .claude/skills/run-chalk/ui-sweep.mjs --headed --cycle
node .claude/skills/run-chalk/ui-sweep.mjs --headed --groups
node .claude/skills/run-chalk/ui-sweep.mjs --headed --season=neutral
node .claude/skills/run-chalk/ui-sweep.mjs --headed --season=neutral --scene="The Hatch"
```

The last five commands are demos. They run until you close the window or stop the node process.
Run a demo in the background, so that the window stays open after the call.
Each user registers with Argon2id, so setup takes some time. More users take more time.

## Reading the output

The script deletes `/tmp/chalk-sweep/` at the start and writes all files there:

- Screenshots, as `.png` files.
- `probe.log`, with internal steps and caught errors.
- `metrics.json`, from the default pass.
- `credentials.txt`, in headed mode only. It holds the shared password and the TOTP secret of every user.

The measurements go to standard output, not to `probe.log`.

The season demo prints `SCENE <key>: <name>` for each target scene. If the demo gave up after 25 tries, the line ends with `(wanted <name>)`.
If the name is `(none)`, no visit showed. `probe.log` has one line for each try.

The voice sweep prints one line for each step, for example `two-cams`. Each line shows the result for the four viewport sizes.
`ok` means that all tiles and cards fit in the stage.
`CLIPPED` means that the stage content is taller than the stage, or that a tile or card goes past the stage edge.
The `v=` value lists the video tile sizes. The `c=` value is the number of cards.
The labels are `one-cam`, `two-cams`, `three-cams`, `all-cams`, and `forced-grid`. The label `all-cams` means that every user has a camera on.

Screenshots to open:

- `<theme>.png` and `<theme>-hover-sidebar.png`: the shell with an empty channel, and the sidebar with a hovered row.
- `<theme>-feed.png`: the channel with messages, for each theme.
- `phone-feed.png` and `phone-list.png`: the phone width (with `--phone`).
- `focus-row.png` and `focus-search.png`: keyboard focus.
- `composer-*.png`: the composer.
- `voice-*.png`: the voice room (`--voice-only`).
- `vs-*.png`: the voice sweep. The files `vs-<label>-1229x700.png` show each step at the smallest height.

For many screenshots, a contact sheet (all images in one grid) is faster to review than single files.

## Traps

- The avatar nudge and the "what's new" note cover the page after signup. The script dismisses both. If you add a step, dismiss them first.
- A channel picks bob by name. With several friends, the first friend is not always bob, and bob then never sees the channel.
- The web bundle is embedded in chalkd. A change to the client is not on screen until `node build.mjs` and a chalkd rebuild and restart.
- The web bundle must include phase 129-15 or later for `data-scene`. If it does not, every try fails.
- A headed window needs the live desktop session. A headless-only environment gets no window.
