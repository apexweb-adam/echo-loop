// Builds release/echo-loop-offline.html: the whole game in one file that also runs from a double click (file://).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "vite";

const tmp = "release/.build";
await build({ base: "./", logLevel: "warn", build: { outDir: tmp, emptyOutDir: true, chunkSizeWarningLimit: 900, modulePreload: false, cssCodeSplit: false, rollupOptions: { output: { codeSplitting: false } } }, configFile: false });
let html = readFileSync(`${tmp}/index.html`, "utf8");
const file = (path) => readFileSync(`${tmp}/${path.replace(/^\.\//, "")}`, "utf8");
const script = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/), style = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/);
if (!script || !style) throw new Error("unexpected build output: no script or stylesheet tag");
html = html.replace(script[0], "").replace(style[0], () => `<style>${file(style[1])}</style>`)
  .replace("</body>", () => `<script type="module">${file(script[1]).replaceAll("</script", "<\\/script")}</script>\n</body>`);
if (/(?:src|href)="\.\//.test(html)) throw new Error("the offline file still points at another file");
mkdirSync("release", { recursive: true });
writeFileSync("release/echo-loop-offline.html", html);
rmSync(tmp, { recursive: true });
console.log(`release/echo-loop-offline.html ${(html.length / 1000).toFixed(0)} kB`);
