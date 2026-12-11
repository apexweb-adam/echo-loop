# Echo Loop

A time-loop action puzzle for the browser. Every loop lasts a few seconds. When it ends, your past self comes back
as an **echo** that repeats exactly what you did, and the only way through a room is to plan with your own past:
one echo holds the door plate, another drops the core's shield, you go in and break the core.

- 5 rooms: First Echo, Held Door, Crossfire, Relay, The Warden (boss core that fires radial bursts)
- 8 mutations picked between loops (seeded offers): thicker echoes, faster fire, piercing shots, longer loops,
  echoes that explode when they fall, faster dash, echo damage boost, wider plates
- Enemies target the nearest body, echoes included, so changing the present can get your past killed
- Deterministic 60 Hz simulation (`src/core`), no DOM, fully unit tested; Three.js renderer + WebAudio blips (`src/game`)

Controls: WASD / arrows move, mouse aim, click (or J) fire, Space dash, E end the loop early, Esc pause,
1/2/3 pick a mutation, N skip, M mute, V reduced effects (no bloom/shake, fewer sparks; both saved
in localStorage, and reduced effects defaults on with `prefers-reduced-motion`).

## Run

```bash
npm install
npm run dev        # local dev server
npm test           # vitest: input encoding, loop mechanics, enemies, every room solvable
npm run typecheck
npm run build      # static build in dist/ (index.html at the root, relative paths)
npm run sim        # headless play-through of all rooms with the reference solutions
```

## How it works

- `src/core/sim.ts`: fixed-tick world. Each tick the live input is packed into 12 bits and appended to the current
  recording. At loop end the recording becomes an echo; next loop every echo is fed its recording tick by tick.
  Echoes, enemies and bullets update in a fixed order, so a replay is exact unless the world around it changes.
- `src/core/levels.ts`: rooms as data (walls, doors tied to plates, shield plates, enemy spawns with timings, core).
- `src/core/solutions.ts`: a reference plan per loop for each room. Tests use it to prove each room is winnable
  inside its loop budget, with and without mutations; the title screen uses it as an attract mode.

## Status (2026-12-09)

Playable vertical slice: all 5 rooms, mutations, HUD, title / pick / clear / run-over / victory screens,
resize handling, no network calls, no login, no ads. Next: art pass (models, post-processing), music,
room-intro camera, echo ghost trails, accessibility options, balance pass.

License: MIT.
