# Echo Loop

**Your only ally is who you were a moment ago.**

**[Play in the browser](https://apexweb-adam.github.io/echo-loop/)** or [download it as one file](https://github.com/apexweb-adam/echo-loop/releases/latest/download/echo-loop-offline.zip). Desktop, keyboard needed.

![Echo Loop](docs/chroma/thumbnail.png)

A time-loop puzzle for the browser. A loop lasts a few seconds. When it ends, time rewinds and that run comes back
as an **echo** that repeats exactly what you did. One echo stands on the plate that opens the door, another drops the
shield, and you walk through and break the core. Every room is a plan you make with yourself.

- **5 rooms**, from a wordless first lesson to The Warden, a core that shoots back.
- **8 mutations** to pick between loops: sturdier echoes, piercing shots, longer loops, echoes that explode, and more.
- **Changing the present changes the past's fate.** Enemies hunt whoever is closest, echoes included.
- **Your past selves are the band.** The first echo holds the bass, the second the arpeggio, the third the drums,
  the fourth the melody. The band fills in as echoes join and time runs out. When an echo falls, its instrument stops.
- **The ending is a picture of you:** the paths of you and your echoes from the attempt that cleared each room. You can
  save it.

## Controls

| | Mouse and keyboard | Keyboard only |
| --- | --- | --- |
| Move | WASD | WASD or arrows |
| Aim | mouse | automatic |
| Fire | left button | J or K |
| Dash | Space or Shift | Space or Shift |
| Close the loop early | E | E |
| Restart room / pause | R / Esc | R / Esc |
| Menus | click | arrows and Enter, 1 2 3 for cards, N for none |

M turns sound off, V reduces effects (no bloom, shake, flashes or screen tear), F toggles fullscreen. Sound and effects
settings are remembered, and reduced effects starts on if your system asks for reduced motion.

You are amber and solid. Echoes are blue, see-through and numbered. Enemies are magenta and spiky. The three stay
distinct under simulated protanopia, deuteranopia and tritanopia (`test/presentation.test.ts`).

## Run it

Needs Node 22.12 or newer (22, 24 or 26+). The browser smoke test also needs Python with Playwright and Pillow.

```bash
npm ci
npm run dev        # local dev server
npm run build      # static site in dist/, relative paths, works from any folder on any static host
npm run offline    # the whole game as one file, release/echo-loop-offline.html, playable with a double click
npm run verify     # typecheck, tests, build, bundle size and browser smoke test
npm run capture    # re-render the stills and the video in docs/chroma/ (also needs ffmpeg)
```

## How it works

- `src/core/` is a deterministic 60 Hz simulation with no DOM. Each tick the live input is packed into 12 bits and
  appended to the recording. At the end of a loop the recording becomes an echo that is fed the same inputs tick by
  tick, so a replay is exact unless the world around it changes.
- `src/core/solutions.ts` holds a reference plan for every room. Tests use it to prove each room can be won.
- `src/game/` draws and plays it. Three.js is the only runtime dependency. Every model, shader, letter, icon, note and
  sound effect is made by code in this repository: there are no image, font, audio or model files to load.
- The tempo of each room is bent so that one time loop is a whole number of bars. The rewind always lands on a downbeat.
- The game makes no network calls apart from loading its own files. No login, ads, analytics or cookies.
- `?autopilot` (reference plan at 10x speed) and `?capture` (clock advanced by script) exist for tests and for making
  the video. The game does not link to them.

## License

MIT. Three.js is MIT as well; both notices ship with the game in `licenses.txt`.
