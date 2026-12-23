"""Renders the submission stills and the gameplay video from the production build, frame by frame.

Usage: npm run build && python3 scripts/capture.py stills | sound | clip | resume

Everything on screen is the real game (?capture): real simulation, real renderer, real soundtrack. The player is the
scripted pilot in src/game/pilot.ts, not a person, and the clock is advanced by hand so slow
software rendering cannot drop frames. Needs Python Playwright, Pillow and ffmpeg. Writes to docs/chroma/.
"""
import base64, functools, http.server, io, os, shutil, subprocess, sys, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE, OUT, WORK = ROOT / ".capture" / "site", ROOT / "docs" / "chroma", ROOT / ".capture"
FPS = 30
CORES = int(os.environ.get("CAPTURE_CORES", 4))
START = "document.getElementById('start').click()"
CLOSE = "window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))"
CARD = "document.querySelector('.card').click()"
# The video: (second, what happens). A warp is a hard cut to a later loop; the pilot has really played everything before it.
TIMELINE = [(0, ""), (3.6, START), (15.2, "__cap.warp(2, 3)"), (22.4, "__cap.warp(3, 3)"), (27.6, CLOSE), (30.5, CARD), (37.8, "__cap.warp(4, 4)")]
LENGTH = 56.0
# Stills: name, script to run, seconds to advance before the picture.
STILLS = [
    # Four selves leaving the same spot in the last room, with the title screen's own logo and line on top.
    ("thumbnail", """{ const logo = document.querySelector('.logo').outerHTML; __cap.warp(4, 4); __cap.shot('intro');
        document.head.insertAdjacentHTML('beforeend', '<style>#hud, #cues, .banner { visibility: hidden } #card { position: fixed; inset: 0; background: linear-gradient(#04050c00 50%, #04050cd9 82%) } #card .logo * { animation: none !important; stroke-dasharray: none !important } #card .logo { position: absolute; left: 50%; bottom: 168px; width: 1080px !important; translate: -50% 0 } #card p { position: absolute; bottom: 58px; width: 100%; margin: 0; text-align: center; font: 500 36px var(--ui); color: #dbe3ff }</style>');
        document.body.insertAdjacentHTML('beforeend', '<div id="card">' + logo + '<p>Your only ally is who you were a moment ago.</p></div>'); }""", 0.62),
    ("01-title", "", 6.5),
    ("02-meet-your-echo", "__cap.warp(0, 2)", 1.0),
    ("03-crossfire", "__cap.warp(2, 3)", 5.0),
    ("04-rewind", f"__cap.warp(3, 3); __cap.advance(1/60, 312); {CLOSE}", 0.62),
    ("05-the-warden", "__cap.warp(4, 4)", 6.0),
    ("06-loop-closed", "__cap.warp(4, 4)", 17.0),
]


def snapshot() -> None:
    """Long renders read a copy of the build, so a rebuild halfway through cannot mix two versions."""
    shutil.rmtree(SITE, ignore_errors=True)
    shutil.copytree(ROOT / "dist", SITE)


def serve() -> str:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(SITE)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}/index.html?capture"


def with_page(fn, size=(1920, 1080)):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        page = b.new_page(viewport={"width": size[0], "height": size[1]})
        page.set_default_timeout(120000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(serve())
        page.wait_for_function("window.__cap && __cap.ready()")
        result = fn(page)
        b.close()
        if errors: raise SystemExit(f"page errors: {errors[:3]}")
        return result


def still(name: str) -> None:
    from PIL import Image
    _, js, seconds = next(s for s in STILLS if s[0] == name)
    def shoot(page):
        if js: page.evaluate(js)
        page.evaluate(f"__cap.advance(1/60, {round(seconds * 60)})")
        return page.screenshot(), page.evaluate("__echo()")
    png, state = with_page(shoot)
    # Re-encoded from raw pixels: no metadata of any kind reaches the file.
    Image.frombytes("RGB", (1920, 1080), Image.open(io.BytesIO(png)).convert("RGB").tobytes()).save(OUT / f"{name}.png", optimize=True)
    print(name, state["mode"], state["level"], "loop", state["loop"], "tick", state["tick"], flush=True)


def play(page, start: int, end: int, each=None) -> None:
    """Advance frames [0, end); frames before `start` are skipped without drawing."""
    cues = {round(t * FPS): js for t, js in TIMELINE}
    n = 0
    while n < end:
        if cues.get(n): page.evaluate(cues[n])
        stop = min([c for c in cues if c > n] + [end])
        if n < start: stop = min(stop, start); page.evaluate(f"__cap.advance(1/{FPS}, {stop - n})"); n = stop; continue
        page.evaluate(f"__cap.advance(1/{FPS}, 1)")
        if each: each(n)
        n += 1


def sound() -> None:
    """The score and effects of the whole timeline, rendered offline by the game's own audio engine."""
    total, log = round(LENGTH * FPS), []
    def record(page):
        page.evaluate(f"__cap.listen({LENGTH})")
        cues = {round(t * FPS): js for t, js in TIMELINE}
        last = None
        for n in range(total):
            if cues.get(n): page.evaluate(cues[n])
            s = page.evaluate(f"(__cap.advance(1/{FPS}, 1), __echo())")
            k = (s["mode"], s["level"], s["loop"])
            if k != last: last = k; log.append(f"{n / FPS:6.2f}s  {' '.join(map(str, k))}")
        return page.evaluate("__cap.sound()")
    (WORK / "sound.wav").write_bytes(base64.b64decode(with_page(record, (160, 90))))
    print("\n".join(log), flush=True)


def shard(i: int, of: int) -> None:
    total = round(LENGTH * FPS)
    start, end = total * i // of, total * (i + 1) // of
    t0 = time.time()
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", str(unfinished := WORK / f"unfinished{i}.mp4")], stdin=subprocess.PIPE)
    with_page(lambda page: play(page, start, end, lambda n: enc.stdin.write(page.screenshot(type="jpeg", quality=95))))
    enc.stdin.close()
    if enc.wait(): raise SystemExit(f"encoder failed on part {i}")
    unfinished.rename(WORK / f"part{i}.mp4")
    print(f"part {i}: frames {start}-{end - 1} in {time.time() - t0:.0f}s", flush=True)


def together(jobs: list[list[str]], at_once: int) -> None:
    # Software rendering would take the whole machine for an hour. Two at a time on four cores, at low priority, is nearly as fast.
    if hasattr(os, "sched_setaffinity"): os.sched_setaffinity(0, sorted(os.sched_getaffinity(0))[-CORES:]); os.nice(10)
    queue, live, bad = list(jobs), [], 0
    while queue or live:
        while queue and len(live) < at_once: live.append(subprocess.Popen([sys.executable, __file__, *queue.pop(0)]))
        for p in [p for p in live if p.poll() is not None]: live.remove(p); bad += p.returncode != 0
        time.sleep(0.2)
    if bad: raise SystemExit(f"{bad} capture job(s) failed")


def clip(shards: int, fresh: bool) -> None:
    if fresh:
        snapshot()
        for old in WORK.glob("part*"): old.unlink()
    # Finished parts stay, so an interrupted render picks up where it stopped (same snapshot of the build).
    together([*([["sound"]] if fresh else []), *[["shard", str(i), str(shards)] for i in range(shards) if not (WORK / f"part{i}.mp4").exists()]], 2)
    (WORK / "parts.txt").write_text("".join(f"file 'part{i}.mp4'\n" for i in range(shards)))
    fade = f"afade=t=out:st={LENGTH - 1.5}:d=1.5"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-i", str(WORK / "parts.txt"), "-i", str(WORK / "sound.wav"), "-vf", f"fade=t=in:d=0.4,fade=t=out:st={LENGTH - 0.8}:d=0.8", "-af", fade,
                    "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-map_metadata", "-1", "-movflags", "+faststart", str(OUT / "gameplay.mp4")], check=True)
    print("wrote docs/chroma/gameplay.mp4")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); WORK.mkdir(exist_ok=True)
    match sys.argv[1:]:
        case ["stills"]: snapshot(); together([["still", s[0]] for s in STILLS], 2)
        case ["still", name]: still(name)
        case ["sound"]: sound()
        case ["clip"]: clip(20, True)
        case ["resume"]: clip(20, False)
        case ["shard", i, of]: shard(int(i), int(of))
        case _: raise SystemExit(__doc__)
