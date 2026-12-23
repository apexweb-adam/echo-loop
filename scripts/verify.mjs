// The full gate. Steps that do not depend on each other run side by side; every step always runs and any failure fails the gate.
import { spawn } from "node:child_process";

const run = (name, cmd, args) => new Promise((done) => {
  const t0 = Date.now(), p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0" } });
  let out = "";
  p.stdout.on("data", (d) => { out += d; });
  p.stderr.on("data", (d) => { out += d; });
  p.on("error", (e) => { out += e; });
  p.on("close", (code) => { console.log(`\n=== ${name}: ${code === 0 ? "PASS" : "FAIL"} (${((Date.now() - t0) / 1000).toFixed(1)}s)\n${out.trim()}`); done(code === 0); });
});
const all = async (...steps) => (await Promise.all(steps.map((s) => run(...s)))).every(Boolean);

const code = await all(["typecheck", "npx", ["tsc", "--noEmit"]], ["unit tests", "npx", ["vitest", "run"]], ["build", "npx", ["vite", "build"]], ["one-file build", "node", ["scripts/offline-file.mjs"]]);
const built = await all(["bundle size", "node", ["scripts/check-bundle.mjs"]], ["browser smoke", "python3", ["scripts/browser-smoke.py"]]);
console.log(code && built ? "\nVERIFY PASS" : "\nVERIFY FAIL");
process.exit(code && built ? 0 : 1);
