// Headless smoke run: plays every room with the reference solutions and prints the outcome.
import { createWorld, nextLoop, nextRoom, step, score } from "../src/core/sim.ts";
import { SOLUTIONS, scripted } from "../src/core/solutions.ts";

const w = createWorld(Number(process.argv[2] ?? 1));
for (;;) {
  const plan = SOLUTIONS[w.level.id]!;
  const policy = scripted(plan[Math.min(w.loop - 1, plan.length - 1)]!);
  while (w.status === "playing") step(w, policy(w));
  const alive = w.bodies.filter((b) => b.alive).length;
  console.log(`${w.level.name} loop ${w.loop}: ${w.status} core ${w.core.hp}/${w.core.maxHp} alive ${alive}/${w.bodies.length} plates ${w.plates.map(Number).join("")}`);
  if (w.status === "loopEnd") nextLoop(w, w.offer[0]);
  else if (w.status === "roomClear") nextRoom(w);
  else break;
}
console.log(`final: ${w.status}, score ${score(w)}, kills ${w.stats.kills}, mutations ${w.mutations.join(",")}`);
