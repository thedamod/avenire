import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const CAPTURE_OVERLAY_TITLE = "Avenire Capture Overlay";
export const AVA_OVERLAY_TITLE = "Avenire Ask Ava";

const hyprctl = async (...args: string[]) =>
  (await promisify(execFile)("hyprctl", args, { timeout: 750, maxBuffer: 16_384 })).stdout.trim();

/** Hyprland can blur even fully transparent window pixels. Match only our overlay titles. */
export async function applyHyprlandOverlayStyle(): Promise<void> {
  const title = `^(${CAPTURE_OVERLAY_TITLE}|${AVA_OVERLAY_TITLE})$`;
  const name = "avenire-overlay";
  const lua = `hl.window_rule({ name = "${name}", match = { initial_title = "${title}" }, float = true, no_blur = true, no_shadow = true, border_size = 0, rounding = 0, no_anim = true })`;
  if ((await hyprctl("eval", lua).catch(() => "")) === "ok") return;
  // Hyprland's pre-Lua named-rule syntax.
  const rule = `name ${name}, match:initial_title ${title}, float on, no_blur on, no_shadow on, border_size 0, rounding 0, no_anim on`;
  const result = await hyprctl("keyword", "windowrule", rule);
  if (result !== "ok") throw new Error(result);
}

export async function hyprlandFocusFollowsMouse(): Promise<boolean> {
  const value = JSON.parse(await hyprctl("-j", "getoption", "input:follow_mouse"));
  // 2 and 3 change mouse focus independently of keyboard focus.
  return value.int === 1;
}
