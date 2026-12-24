# Chroma Awards Season 2: Echo Loop

Deadline: **Fri Jan 8 2027, 07:45 UTC**. Division: Games. The source is public on GitHub.
The game is not hosted yet and nothing has been submitted.

## Suggested entry

| Field | Text |
| --- | --- |
| Title | Echo Loop |
| Tagline | Your only ally is who you were a moment ago. |
| Category | **Puzzle & Strategy** |
| Short description | A time-loop puzzle where every run you make comes back as an echo, and the only way through a room is to plan with your own past. |

Full text, ready to paste: `docs/chroma/SUBMISSION_TEXT.md`.

**Why Puzzle & Strategy.** The question in every room is what to do now so that it helps you later. Shooting is how a
plan is carried out, and it aims itself for keyboard players. In an action category the game would be compared on
combat depth, which is its thinnest part.

## What changed for this entry

**The first minute.** Room 1 teaches the echo by doing it. Lit keys show the way to a plate, a ring fills while you
stand on it, time rewinds without a key press, and the camera closes in on the two of you: "You, a moment ago" and
"You, now". Your echo opens the core, you break it. No menu appears before that has landed. The first plate now sits
against the wall, because a test with real key presses showed that a newcomer who simply holds A walked across the old
one and off it again.

**Reading the screen.** You are amber and solid, past selves are blue, see-through and numbered, enemies are magenta
and spiky. Dots on the floor show where each echo is about to go. A tape at the top shows every loop as a track: where
each self holds a plate, fires or falls.

**Feel.** Rewind with tape tear and reversed motion, short freeze on hits, camera shake and kick, shock rings,
particles, slow motion at the first meeting, a release of all echoes at the end.

**Sound.** All synthesised while you play. Each room has its own key, chords and tempo, and each echo holds an
instrument that stops if that echo falls. The band fills in as echoes join and time runs out. The tempo is bent so that a loop is a whole number of bars. Shots and hits are
tuned to the current chord, and big moments duck the music. Audio starts on the first key or click.

**Ending.** The paths from the attempt that cleared each room are drawn as one picture that can be saved.

**Access.** Keyboard-only play with automatic aim, menus on arrows and Enter, pause, reduced effects (on by default when
the system asks for reduced motion), interface that scales with the window.

**Under the hood.** The simulation is still deterministic; the original 36 tests pass unmodified. Full-screen effects
cost less: only the scene is multisampled and bloom runs at half size.

## Verification (2026-12-24, Node 24.22.1)

| | Before (first version) | After |
| --- | --- | --- |
| `npm run verify` | PASS | PASS |
| Unit tests | 36 of 36 | 72 of 72, also in shuffled order |
| Largest chunk (limit 500 kB) | 352.4 kB | 352.4 kB |
| Total build (own limit 800 kB) | 608.5 kB | 691.2 kB |
| Browser: autopilot through all 5 rooms to the ending | PASS | PASS |
| Browser: first minute with real keys and mouse | title, play, pick | tutorial, keyboard-only room clear, room 2, pause, settings, pick |
| Browser: one-file build from `file://` | did not exist | PASS, mute as the first key included |
| Console errors, failed or external requests | none | none |

- Colours: amber, every echo blue and hostile magenta stay clearly apart under simulated protanopia, deuteranopia and
  tritanopia (automated test).
- Soundtrack, measured on the 56-second video: -17.1 LUFS, true peak -0.9 dBFS, no clipped samples, no silent gaps.
- Every commit on `main` has the project's GitHub no-reply identity as author and committer. History was rewritten
  for that and to reword three lines in the checklists. No code changed.
- gitleaks: no leaks in the working folder and none in the history (`gitleaks dir .`, `gitleaks git .`).

### Not verified

- **Speed on a real graphics card.** This machine has none, so the browser tests draw on the CPU at a few frames a
  second. The game lowers its own quality when frames are slow, but it should be played on an ordinary laptop before
  submitting.
- **How it sounds to a person.** Levels and timing are measured. Nobody has listened to it yet.
- **A first-time player.** The tutorial was tested by script. One person who has never seen it would tell more.
- Firefox and Safari. Only Chromium was available.
- Touch is not supported. Phones show a note that a keyboard is needed.

## AI tools, honestly

- **AI coding assistants:** Claude Code (Anthropic's Claude models) wrote the code, shaders, synthesizer, tests, capture
  scripts and these texts under the owner's direction. The owner should add any other assistant used for the first version.
- **AI-generated images, video, music or voices:** none. All visuals and audio are computed by the game's code.
- **Third-party material:** Three.js (MIT). No fonts, samples, models, textures or existing characters.

The form asks for at least one AI tool. Coding assistants are the truthful answer. If the rules turn out to require a
generative media tool, that is a decision for the owner and not something to claim.

## Files

| File | What it is |
| --- | --- |
| `docs/chroma/thumbnail.png` | Thumbnail, 1920x1080 |
| `docs/chroma/01-title.png` to `06-loop-closed.png` | Six screenshots, 1920x1080 |
| `docs/chroma/gameplay.mp4` | Gameplay video, 1920x1080, 30 fps, 56 seconds, 23 MB, with sound |
| `docs/chroma/SUBMISSION_TEXT.md` | Text for the form |
| `dist/` (`npm run build`) | The website to host |
| `release/echo-loop-offline.html` (`npm run offline`) | One-file download, double click to play |

Pictures and video come from the real game through `npm run capture`. A scripted pilot plays in them, and the thumbnail
places the title screen's logo over a frame of the last room.

## Owner checklist

- [ ] Play it once on a normal computer with sound on, start to finish.
- [ ] Read the current rules on the Chroma Awards site: category names, AI-tool wording, file limits, age and region.
- [ ] Create or sign in to the Chroma Awards account.
- [ ] Decide where to host. Any static host works. Upload the contents of `dist/`; no server code, no settings.
- [ ] Put `release/echo-loop-offline.html` somewhere public for the download link.
- [ ] Confirm the AI tools paragraph, including tools used for the first version.
- [ ] Check whether entering an earlier jam with this game (see `docs/archive/`) affects eligibility.
- [ ] Open both public links in a private window, then submit before the deadline.
