"""Headless browser smoke test for the production build.

Usage: npm run build && python3 scripts/browser-smoke.py
Serves dist/ on a local port, opens it in headless Chromium (SwiftShader WebGL),
starts a run, plays ~6 s with keyboard/mouse input, ends the loop, picks a
mutation and fails on any console error, page error or failed request.
Screenshots go to docs/smoke-*.png.
"""
import functools, http.server, io, sys, threading, time
from PIL import Image
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=str(DIST))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def main() -> int:
    if not (DIST / "index.html").exists():
        print("dist/ missing: run npm run build first"); return 2
    srv = serve()
    url = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    problems: list[str] = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"])
        page = b.new_page(viewport={"width": 1280, "height": 720})
        page.on("console", lambda m: problems.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
        page.on("requestfailed", lambda r: problems.append(f"requestfailed: {r.url}"))
        t0 = time.time()
        page.goto(url, wait_until="load")
        page.wait_for_selector("#start", timeout=15000)
        print(f"title visible after {time.time()-t0:.2f}s")
        page.wait_for_timeout(1200)
        page.screenshot(path=str(ROOT / "docs/smoke-title.png"))
        page.click("#start")
        page.wait_for_timeout(500)
        page.mouse.move(900, 300)
        page.keyboard.down("KeyW"); page.mouse.down(); page.wait_for_timeout(1500)
        page.keyboard.up("KeyW"); page.keyboard.down("KeyD"); page.wait_for_timeout(1500)
        page.keyboard.press("Space"); page.keyboard.up("KeyD"); page.mouse.up()
        page.wait_for_timeout(3000)
        hud = page.evaluate("!document.getElementById('hud').classList.contains('hidden')")
        if not hud: problems.append("HUD hidden during play")
        loop_txt = page.inner_text("#loop")
        # rendered frame must not be a flat colour (read from a screenshot: WebGL buffer is not preserved)
        shot = page.screenshot(path=str(ROOT / "docs/smoke-play.png"), clip={"x": 0, "y": 80, "width": 1280, "height": 560})
        img = Image.open(io.BytesIO(shot)).convert("RGB").resize((128, 56))
        uniq = len(img.quantize(colors=256, method=Image.Quantize.MEDIANCUT).getcolors() or [])
        if uniq < 8: problems.append(f"canvas looks blank ({uniq} colours)")
        page.keyboard.press("KeyE")
        page.wait_for_timeout(1500)
        picked = page.locator(".card").count()
        page.screenshot(path=str(ROOT / "docs/smoke-pick.png"))
        if picked == 0: problems.append("no mutation cards after ending the loop")
        else:
            page.keyboard.press("Digit1"); page.wait_for_timeout(2500)
            page.screenshot(path=str(ROOT / "docs/smoke-loop2.png"))
        fps = page.evaluate("""() => new Promise(r => { let n=0; const t=performance.now(); const f=()=>{ n++; if (performance.now()-t<2000) requestAnimationFrame(f); else r(n/2); }; requestAnimationFrame(f); })""")
        print(f"loop HUD: {loop_txt!r}; distinct colours in play frame: {uniq}; mutation cards: {picked}; headless fps (SwiftShader, CPU): {fps:.0f}")
        # Phase 2: full run with the test-only autopilot (?autopilot), through every room to the victory screen.
        page2 = b.new_page(viewport={"width": 1280, "height": 720})
        page2.on("pageerror", lambda e: problems.append(f"pageerror (autopilot): {e}"))
        page2.on("console", lambda m: problems.append(f"console.{m.type} (autopilot): {m.text}") if m.type == "error" else None)
        page2.goto(url + "?autopilot", wait_until="load")
        page2.wait_for_selector("#start", timeout=15000)
        page2.click("#start")
        seen, t1, state = [], time.time(), {}
        while time.time() - t1 < 240:
            state = page2.evaluate("window.__echo()")
            tag = f"{state['level']}:{state['mode']}"
            if not seen or seen[-1] != tag: seen.append(tag)
            if state["mode"] == "won": break
            if state["mode"] == "pick": page2.keyboard.press("KeyN")
            elif state["mode"] == "clear": page2.keyboard.press("Enter")
            elif state["mode"] == "over": problems.append(f"autopilot ran out of loops in {state['level']}"); break
            page2.wait_for_timeout(150)
        page2.screenshot(path=str(ROOT / "docs/smoke-victory.png"))
        rooms = sorted({t.split(":")[0] for t in seen})
        print(f"autopilot: reached mode={state.get('mode')} after {time.time()-t1:.0f}s, rooms visited {len(rooms)}: {', '.join(rooms)}")
        if state.get("mode") != "won": problems.append("autopilot run did not reach the victory screen")
        b.close()
    srv.shutdown()
    for pr in problems: print("PROBLEM", pr)
    print("SMOKE", "FAIL" if problems else "PASS")
    return 1 if problems else 0

if __name__ == "__main__":
    sys.exit(main())
