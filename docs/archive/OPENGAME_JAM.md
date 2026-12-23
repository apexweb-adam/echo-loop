# OpenGame Jam #1 submission checklist (Echo Loop)

> Archived. This was the checklist for an earlier jam, and the pictures in this folder show the build from that time.
> The current materials are in `docs/CHROMA_S2.md` and `docs/chroma/`.

Deadline: Fri Dec 18 2026 23:59 PT = **Sat Dec 19 2026 07:59 UTC**. Nothing has been uploaded or submitted.

## Ready (verified 2026-12-16)
- [x] Static build in `dist/` with relative paths (`npm run build`), index.html at the root
- [x] Desktop browser, free, no login, no ads, no crypto, no external network calls
- [x] Made during the jam (first commit 2026-12-09, jam started Nov 18)
- [x] Complete game: 5 rooms + victory screen; autopilot run reaches the end in headless Chromium
- [x] Performance: no chunk > 500 kB, bloom lazy-loaded, auto-disables on slow frames; ~40 fps on CPU rendering
- [x] Tests (vitest), typecheck, gitleaks clean

## Needs the owner
- [ ] OpenGame account (one account only; a second account disqualifies) and OK to publish the game publicly
- [ ] Upload `dist/` (zip or OpenGame CLI), set title, genre (Action & adventure, or Puzzle), cover image
      (use `smoke-loop2.png` or `loop2-bloom-trails.png`), short description below
- [ ] Optional: Chroma Awards Game division cross-submission (by Jan 8 07:45 UTC)

## Store text (draft)
**Echo Loop** - Every loop, your past selves come back. Each run lasts a few seconds; when it ends, that run
replays as an echo that repeats exactly what you did. Hold a door with yesterday's you, drop a shield with the
loop before, then go in and break the core. 5 rooms, 8 mutations, one boss, and enemies that target your echoes
too, so changing the present can get your past killed.
Controls: WASD move, mouse aim, click fire, Space dash, E end loop early, M mute, V reduced effects.
