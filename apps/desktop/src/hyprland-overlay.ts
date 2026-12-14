import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const CAPTURE_OVERLAY_TITLE = "Avenire Capture Overlay";
export const AVA_OVERLAY_TITLE = "Avenire Ask Ava";

const hyprctl = async (...args: string[]) =>
  (await promisify(execFile)("hyprctl", args, { timeout: 750, maxBuffer: 16_384 })).stdout.trim();

/** Scope compositor styling and activation to Avenire's three window types. */
export async function applyHyprlandOverlayStyle(): Promise<void> {
  const captureTitle = `^${CAPTURE_OVERLAY_TITLE}$`;
  const promptTitle = `^${AVA_OVERLAY_TITLE}$`;
  const lua = [
    `hl.window_rule({ name = "avenire-overlay", match = { initial_title = "${captureTitle}" }, float = true, no_blur = true, no_shadow = true, border_size = 0, rounding = 0, no_anim = true })`,
    `hl.window_rule({ name = "avenire-prompt", match = { initial_title = "${promptTitle}" }, float = true, no_shadow = true, border_size = 0, rounding = 10, no_anim = true })`,
    `hl.window_rule({ name = "avenire-main-focus", match = { initial_title = "^Avenire$" }, focus_on_activate = true })`,
  ].join("\n");
  if ((await hyprctl("eval", lua).catch(() => "")) === "ok") return;
  const rules = [
    `name avenire-overlay, match:initial_title ${captureTitle}, float on, no_blur on, no_shadow on, border_size 0, rounding 0, no_anim on`,
    `name avenire-prompt, match:initial_title ${promptTitle}, float on, no_shadow on, border_size 0, rounding 10, no_anim on`,
    "name avenire-main-focus, match:initial_title ^Avenire$, focus_on_activate on",
  ];
  for (const rule of rules) {
    const result = await hyprctl("keyword", "windowrule", rule);
    if (result !== "ok") throw new Error(result);
  }
}

export async function hyprlandFocusFollowsMouse(): Promise<boolean> {
  const value = JSON.parse(await hyprctl("-j", "getoption", "input:follow_mouse"));
  // 2 and 3 change mouse focus independently of keyboard focus.
  return value.int === 1;
}
