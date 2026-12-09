import type { Mods } from "./types.ts";

export interface Mutation {
  id: string;
  name: string;
  text: string;
  apply: (m: Mods) => Mods;
}

export const MUTATIONS: readonly Mutation[] = [
  { id: "thick-echoes", name: "Thick Echoes", text: "Echoes survive one extra hit.", apply: (m) => ({ ...m, echoHp: m.echoHp + 1 }) },
  { id: "overclock", name: "Overclock", text: "Everyone fires 25% faster.", apply: (m) => ({ ...m, fireRateMul: m.fireRateMul * 0.75 }) },
  { id: "resonance", name: "Resonance", text: "Ally shots pierce one more enemy.", apply: (m) => ({ ...m, pierce: m.pierce + 1 }) },
  { id: "long-loop", name: "Long Loop", text: "Each loop lasts 5 seconds longer.", apply: (m) => ({ ...m, loopBonusTicks: m.loopBonusTicks + 300 }) },
  { id: "volatile", name: "Volatile Echoes", text: "Echoes burst when they fall, shredding nearby enemies.", apply: (m) => ({ ...m, volatileEchoes: true }) },
  { id: "quickstep", name: "Quickstep", text: "Dash recharges 40% faster.", apply: (m) => ({ ...m, dashCdMul: m.dashCdMul * 0.6 }) },
  { id: "chorus", name: "Chorus", text: "Echo shots deal 50% more damage.", apply: (m) => ({ ...m, echoDamageMul: m.echoDamageMul * 1.5 }) },
  { id: "wide-plates", name: "Wide Plates", text: "Pressure plates grow 35% wider.", apply: (m) => ({ ...m, plateRadiusMul: m.plateRadiusMul * 1.35 }) },
];

export function mutationById(id: string): Mutation | undefined {
  return MUTATIONS.find((m) => m.id === id);
}
