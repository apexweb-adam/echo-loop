"""Headless browser smoke test for the production build.

Usage: npm run build && npm run offline && python3 scripts/browser-smoke.py [play|run|offline|all]

Serves dist/ on a local port and opens it in headless Chromium (SwiftShader WebGL). The parts share nothing,
so `all` runs them side by side:
  play  a person's first minute in real time with real key and mouse events: title, tutorial loop, the automatic
        rewind, loop 2, core broken, room 2, early loop end, mutation pick by keyboard, pause, settings, reduced effects
  run   the ?autopilot reference solution through all 5 rooms to the ending
  offline  release/echo-loop-offline.html opened straight from disk: mute as the first key, sound back on, up to a running loop.
           Also renders the soundtrack to prove that a mute during its fade-in holds
Fails on any console error, page error, failed request or request that leaves the local server.
Screenshots go to .smoke/ (git-ignored).
"""
import array, base64, functools, http.server, io, os, signal, subprocess, sys, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST, SHOTS = ROOT / "dist", ROOT / ".smoke"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]


def serve() -> str:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(DIST)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}/"


def watch(page, base: str, problems: list[str]) -> None:
    page.on("console", lambda m: problems.append(f"console: {m.text[:300]}") if m.type == "error" else None)
    page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
    page.on("requestfailed", lambda r: problems.append(f"request failed: {r.url}"))
    page.on("request", lambda r: problems.append(f"external request: {r.url}") if not r.url.startswith((base, "data:", "blob:")) else None)


state = lambda page: page.evaluate("__echo()")


def until(page, what: str, cond: str, problems: list[str], seconds: float = 90) -> bool:
    try:
        page.wait_for_function(f"(() => {{ const s = __echo(); return {cond}; }})()", timeout=seconds * 1000, polling=50)
        return True
    except Exception:
        problems.append(f"timed out waiting for {what}: {state(page)}")
        return False


def play(b, base: str, problems: list[str]) -> None:
    from PIL import Image
    page = b.new_page(viewport={"width": 1280, "height": 720})
    page.set_default_timeout(90000)  # software rendering on a busy machine
    watch(page, base, problems)
    t0 = time.time()
    page.goto(base + "index.html", wait_until="load")
    page.wait_for_selector("#start", timeout=90000)
    print(f"[play] title after {time.time() - t0:.2f}s")
    page.wait_for_timeout(700)
    page.screenshot(path=SHOTS / "title.png")
    if state(page)["audio"]: problems.append("audio ran before any user gesture")
    page.keyboard.press("Enter")
    until(page, "play mode", "s.mode === 'play'", problems)
    until(page, "audio after the first key", "s.audio === true", problems)
    # Loop 1: walk left onto the plate; the tutorial must close the loop without another key.
    # Prompts come and go within a second, so an observer notes them instead of a poll that could miss them.
    page.evaluate("""{ window.__prompts = new Set(); for (const c of document.querySelectorAll('.cue')) new MutationObserver(() => c.classList.contains('on') && __prompts.add(c.classList[1])).observe(c, { attributes: true }); }""")
    page.keyboard.down("KeyA"); page.wait_for_timeout(300)
    img = Image.open(io.BytesIO(page.screenshot(path=SHOTS / "play.png"))).convert("RGB").resize((128, 72))
    colours = len(img.quantize(colors=256).getcolors() or [])
    if colours < 24: problems.append(f"canvas looks blank ({colours} colours)")
    until(page, "the automatic rewind", "s.mode === 'rewind' || s.loop === 2", problems)
    page.keyboard.up("KeyA")
    until(page, "loop 2 without a menu", "s.mode === 'play' && s.loop === 2", problems)
    # Loop 2, keyboard only: walk right and hold J; auto-aim has to find the core once the echo opens it.
    page.keyboard.down("KeyJ"); page.keyboard.down("KeyD"); page.wait_for_timeout(500); page.keyboard.up("KeyD")
    page.screenshot(path=SHOTS / "loop2.png")
    until(page, "room 1 cleared by keyboard alone", "s.mode === 'clear'", problems)
    page.keyboard.up("KeyJ")
    missing = {"ring", "tag", "aim"} - set(page.evaluate("[...__prompts]"))
    if missing: problems.append(f"tutorial prompts never appeared: {missing}")
    page.screenshot(path=SHOTS / "clear.png")
    page.keyboard.press("Enter")
    until(page, "room 2", "s.level === 'held-door' && s.mode === 'play' && s.tick > 25", problems)
    # The mouse takes over aiming as soon as it moves.
    page.mouse.move(900, 300); page.mouse.move(940, 320); page.mouse.down(); page.wait_for_timeout(300); page.mouse.up()
    if state(page)["aimBy"] != "mouse": problems.append("mouse did not take over aiming")
    page.keyboard.press("Escape")
    until(page, "pause", "s.mode === 'paused'", problems)
    before = state(page)["tick"]; page.wait_for_timeout(400)
    if state(page)["tick"] != before: problems.append("the loop kept running while paused")
    page.screenshot(path=SHOTS / "paused.png")
    page.keyboard.press("KeyM"); page.keyboard.press("KeyV")
    saved = page.evaluate("localStorage.getItem('echo-loop.settings.v1')")
    if saved != '{"muted":true,"reducedEffects":true}': problems.append(f"settings not saved: {saved}")
    if not page.evaluate("document.body.classList.contains('calm')"): problems.append("reduced effects did not reach the page")
    page.keyboard.press("Escape")
    until(page, "resume", "s.mode === 'play'", problems)
    page.keyboard.press("KeyE")
    until(page, "mutation cards", "s.mode === 'pick'", problems)
    if page.locator(".card").count() != 3: problems.append("expected three mutation cards")
    page.screenshot(path=SHOTS / "pick.png")
    page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
    until(page, "loop 2 of room 2 from a focused card", "s.mode === 'play' && s.loop === 2 && s.level === 'held-door'", problems)
    fps = page.evaluate("new Promise(r => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : r(n / 1.5); }; requestAnimationFrame(f); })")
    print(f"[play] first minute ok; {colours} colours; {fps:.0f} fps on a software renderer; {time.time() - t0:.0f}s")


def run(b, base: str, problems: list[str]) -> None:
    page = b.new_page(viewport={"width": 960, "height": 540})
    page.set_default_timeout(90000)
    watch(page, base, problems)
    t0, seen, s, last = time.time(), [], {}, None
    page.goto(base + "index.html?autopilot", wait_until="load")
    page.wait_for_selector("#start", timeout=90000)
    page.keyboard.press("Enter")
    # A busy machine may be slow, so only a game that stands still counts as stuck.
    moved = time.time()
    while time.time() - moved < 90 and time.time() - t0 < 1200:
        s = state(page)
        now = (s["level"], s["loop"], s["mode"], s["tick"])
        if now != last: moved, last = time.time(), now
        if s["level"] not in seen: seen.append(s["level"])
        if s["mode"] == "won": break
        if s["mode"] == "pick": page.keyboard.press("KeyN")
        elif s["mode"] == "clear": page.click("#next")
        elif s["mode"] == "over": problems.append(f"autopilot ran out of loops in {s['level']}"); break
        page.wait_for_timeout(60)
    page.wait_for_timeout(1500)
    page.screenshot(path=SHOTS / "victory.png")
    print(f"[run] mode={s.get('mode')} after {time.time() - t0:.0f}s, rooms: {', '.join(seen)}")
    if s.get("mode") != "won" or len(seen) != 5: problems.append(f"autopilot did not reach the ending through all 5 rooms: {s}")


def peak(b, base: str, problems: list[str], mute: bool) -> float:
    """Loudest sample after the first second; with `mute`, M is pressed exactly 0.1 s into the fade-in of the sound.
    A live page on a slow machine misses that moment, so the game renders its own sound on a clock moved by hand."""
    page = b.new_page(viewport={"width": 320, "height": 180})
    page.set_default_timeout(90000)
    watch(page, base, problems)
    page.goto(base + "index.html?capture", wait_until="load")
    page.wait_for_function("window.__cap && __cap.ready()")
    wav = base64.b64decode(page.evaluate("""async (mute) => {
      __cap.listen(3); __cap.advance(1 / 60, 6);
      if (mute) window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM" }));
      __cap.advance(1 / 60, 168);
      return await __cap.sound();
    }""", mute))
    page.close()
    return max(map(abs, array.array("h", wav[44:])[96000:])) / 32768  # 48 kHz, two channels


def offline(b, base: str, problems: list[str]) -> None:
    on, off = peak(b, base, problems, False), peak(b, base, problems, True)
    print(f"[offline] peak after 1 s: {on:.3f} with sound, {off:.4f} when muted during the fade-in")
    if on < 0.02: problems.append("the soundtrack rendered silent")
    if off > 0.001: problems.append("a mute during the fade-in did not hold")
    file = ROOT / "release" / "echo-loop-offline.html"
    page = b.new_page(viewport={"width": 640, "height": 360})
    page.set_default_timeout(90000)
    watch(page, file.as_uri(), problems)
    page.goto(file.as_uri())
    page.wait_for_selector("#start")
    # Mute as the very first key, which also starts the sound.
    page.keyboard.press("KeyM")
    until(page, "sound running", "s.audio && s.muted", problems)
    page.wait_for_timeout(900)
    if state(page)["volume"] > 0.01: problems.append(f"muted on the first key but still audible: {state(page)}")
    page.keyboard.press("Control+KeyM")
    if not state(page)["muted"]: problems.append("a browser shortcut reached the game")
    page.keyboard.press("KeyM")
    until(page, "sound back on", "!s.muted && s.volume > 0.7", problems)
    page.keyboard.press("Enter")
    if until(page, "play from a single file", "s.mode === 'play' && s.tick > 30 && s.audio", problems): print("[offline] one-file build plays from file://")


def main(part: str) -> int:
    if not (DIST / "index.html").exists():
        print("dist/ missing: run npm run build first"); return 2
    SHOTS.mkdir(exist_ok=True)
    if part == "all":
        parts = {x: subprocess.Popen([sys.executable, __file__, x], start_new_session=True) for x in ("play", "run", "offline")}
        codes, end = [], time.time() + 1500
        for x, p in parts.items():
            try: codes.append(p.wait(max(1, end - time.time())))
            except subprocess.TimeoutExpired:  # a page stuck in an endless loop never answers, so its own limits cannot fire
                os.killpg(p.pid, signal.SIGKILL)
                print(f"[{x}] PROBLEM no answer, stopped")
                codes.append(1)
        print("SMOKE", "FAIL" if any(codes) else "PASS")
        return int(any(codes))
    from playwright.sync_api import sync_playwright
    problems: list[str] = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=ARGS)
        try: {"play": play, "run": run, "offline": offline}[part](b, serve(), problems)
        except Exception as e: problems.append(f"{type(e).__name__}: {str(e)[:400]}")
        b.close()
    for x in dict.fromkeys(problems): print(f"[{part}] PROBLEM {x}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "all"))
