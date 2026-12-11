/** Player settings persisted in localStorage (render/audio only, never touches the sim). */
export interface Settings { muted: boolean; reducedEffects: boolean }

export const SETTINGS_KEY = "echo-loop.settings.v1";
export const DEFAULT_SETTINGS: Settings = { muted: false, reducedEffects: false };

type Store = Pick<Storage, "getItem" | "setItem">;

/** Parse stored JSON defensively: unknown/garbage values fall back to defaults. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    return {
      muted: typeof o.muted === "boolean" ? o.muted : DEFAULT_SETTINGS.muted,
      reducedEffects: typeof o.reducedEffects === "boolean" ? o.reducedEffects : DEFAULT_SETTINGS.reducedEffects,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function loadSettings(store: Store | null, prefersReducedMotion = false): Settings {
  let raw: string | null = null;
  try { raw = store?.getItem(SETTINGS_KEY) ?? null; } catch { raw = null; }
  const s = parseSettings(raw);
  if (raw === null && prefersReducedMotion) s.reducedEffects = true;
  return s;
}

export function saveSettings(store: Store | null, s: Settings): void {
  try { store?.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* private mode / quota: ignore */ }
}

export function toggle(s: Settings, key: keyof Settings): Settings {
  return { ...s, [key]: !s[key] };
}
