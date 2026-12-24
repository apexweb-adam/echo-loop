# Echo Loop at the Chroma Awards, Season 2

**Division:** Games. **Category:** Puzzle & Strategy.

> Your only ally is who you were a moment ago.

A time-loop puzzle where every run you make comes back as an echo, and the only way through a room is to plan with your
own past.

- **Play:** <https://apexweb-adam.github.io/echo-loop/>
- **Download:** [echo-loop-offline.zip](https://github.com/apexweb-adam/echo-loop/releases/latest/download/echo-loop-offline.zip),
  one file that runs with a double click
- **Watch:** [gameplay.mp4](chroma/gameplay.mp4), 56 seconds with sound
- **Description, controls and credits:** [SUBMISSION_TEXT.md](chroma/SUBMISSION_TEXT.md)

## Why Puzzle & Strategy

The question in every room is what to do now so that it helps you later. Shooting is how a plan is carried out, and it
aims itself for keyboard players.

## Design

**The first minute.** Room 1 teaches the echo by doing it. Lit keys show the way to a plate, a ring fills while you
stand on it, time rewinds without a key press, and the camera closes in on the two of you: "You, a moment ago" and
"You, now". Your echo opens the core, you break it. No menu appears before that has landed. The first plate sits against
the wall, so a newcomer who simply holds A ends up standing on it.

**Reading the screen.** You are amber and solid, past selves are blue, see-through and numbered, enemies are magenta
and spiky. Dots on the floor show where each echo is about to go. A tape at the top shows every loop as a track: where
each self holds a plate, fires or falls.

**Feel.** Rewind with tape tear and reversed motion, short freeze on hits, camera shake and kick, shock rings,
particles, slow motion at the first meeting, a release of all echoes at the end.

**Sound.** All synthesised while you play. Each room has its own key, chords and tempo, and each echo holds an
instrument that stops if that echo falls. The band fills in as echoes join and time runs out. The tempo is bent so that
a loop is a whole number of bars. Shots and hits are tuned to the current chord, and big moments duck the music.

**Ending.** The paths from the attempt that cleared each room are drawn as one picture that can be saved.

**Access.** Keyboard-only play with automatic aim, menus on arrows and Enter, pause, reduced effects (on by default when
the system asks for reduced motion), interface that scales with the window.

## How AI was used

- **AI coding assistants:** Claude Code (Anthropic's Claude models) wrote the code, shaders, synthesizer, tests, capture
  scripts and texts under human direction.
- **AI-generated images, video, music or voices:** none. All visuals and audio are computed by the game's code.
- **Third-party material:** Three.js (MIT). No fonts, samples, models, textures or existing characters.

The pictures and the video come from the real game through `npm run capture`. A scripted pilot plays in them, and the
thumbnail places the title screen's logo over a frame of the last room.

## Quality

`npm run verify` runs all of this:

| Check | Result (version 1.0.0, Node 24) |
| --- | --- |
| Unit tests | 75 of 75, also in shuffled order |
| Largest script file | 352 kB, limit 500 kB |
| Whole site | 691 kB |
| Browser: first minute with real keys and mouse | pass |
| Browser: scripted run through all 5 rooms to the ending | pass |
| Browser: one-file build opened from disk | pass |
| Console errors, failed or external requests | none |

- The simulation is deterministic: the same inputs always give the same run, which is what makes an echo exact.
- Amber, every echo blue and hostile magenta stay clearly apart under simulated protanopia, deuteranopia and tritanopia
  (automated test).
- The soundtrack of the video measures -17.1 LUFS with a true peak of -0.9 dBFS.

## Requirements

A desktop browser with WebGL 2, and a keyboard. The automated tests run in Chromium. Touch is not supported, and phones
show a note that a keyboard is needed. The game lowers its own quality when frames are slow.
