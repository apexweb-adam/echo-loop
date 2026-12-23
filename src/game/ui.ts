/** Interface size: 1 at 720p, growing with the window so HUD, prompts and menus read the same on a big screen. */
export const ui = { scale: 1 };
export const uiScale = (w: number, h: number): number => Math.max(1, Math.min(2.2, h / 760, w / 1240));
export function fitUi(): void {
  ui.scale = uiScale(window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty("--s", ui.scale.toFixed(3));
}
