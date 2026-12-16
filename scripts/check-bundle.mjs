// Fails if any built JS chunk is over 500 kB (minified) or the whole build is over 800 kB.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const dir = new URL("../dist/assets/", import.meta.url).pathname;
const LIMIT = 500 * 1000, TOTAL = 800 * 1000;
let total = 0, bad = 0;
for (const f of readdirSync(dir)) {
  const size = statSync(join(dir, f)).size;
  total += size;
  const flag = f.endsWith(".js") && size > LIMIT ? "  <-- over 500 kB" : "";
  if (flag) bad++;
  console.log(`${(size / 1000).toFixed(1).padStart(8)} kB  ${f}${flag}`);
}
console.log(`${(total / 1000).toFixed(1).padStart(8)} kB  total`);
if (bad || total > TOTAL) { console.error("bundle check FAILED"); process.exit(1); }
console.log("bundle check OK");
