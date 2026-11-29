import { app } from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { enableCompileCache } from "node:module";
import { dirname, join } from "node:path";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { usesWayland } from "./display-selection.ts";

// Chromium can choose Ozone before this entry point runs. Pass the XWayland
// choice on the first process command line that will open Hyprland windows.
// Other Wayland desktops keep their native shortcut portal. The actual
// session type stays intact for capture and shortcuts.
async function relaunchForOverlayPlacement(): Promise<boolean> {
  if (
    process.platform !== "linux" ||
    process.argv.some((arg) => arg === "--ozone-platform" || arg.startsWith("--ozone-platform=")) ||
    app.commandLine.getSwitchValue("ozone-platform") === "x11"
  )
    return false;
  const display = Effect.runSync(
    Config.all({
      session: Config.String("XDG_SESSION_TYPE").pipe(Config.withDefault("")),
      wayland: Config.String("WAYLAND_DISPLAY").pipe(Config.withDefault("")),
      hyprland: Config.String("HYPRLAND_INSTANCE_SIGNATURE").pipe(Config.withDefault("")),
      x11: Config.String("DISPLAY").pipe(Config.withDefault("")),
      appImage: Config.String("APPIMAGE").pipe(Config.withDefault("")),
      appDir: Config.String("APPDIR").pipe(Config.withDefault("")),
    }),
  );
  if (
    !usesWayland(process.platform, display.session, display.wayland) ||
    !display.hyprland ||
    !display.x11
  )
    return false;
  // A development launch can inherit APPIMAGE from an unrelated parent app.
  const fromAppImage =
    display.appImage && display.appDir && process.execPath.startsWith(display.appDir + "/");
  const args = ["--ozone-platform=x11", ...process.argv.slice(1)];
  if (fromAppImage) {
    // The current AppImage's mount and working directory can disappear on exit.
    const child = spawn(display.appImage, args, {
      cwd: dirname(display.appImage),
      detached: true,
      stdio: "ignore",
    });
    try {
      await once(child, "spawn");
    } catch (error) {
      console.warn("Could not relaunch Avenire with XWayland", error);
      return false;
    }
    child.unref();
  } else {
    app.relaunch({ args });
  }
  app.exit(0);
  return true;
}

// Match the Windows shell identity before creating any windows.
if (process.platform === "win32") app.setAppUserModelId("space.avenire.desktop");

// Run before requiring the main bundle so warm launches can reuse its V8 code.
// Cache is optional and lives in this installation's private userData directory.
if (app.isPackaged && !app.getAppPath().includes("/.mount_")) {
  try {
    enableCompileCache(join(app.getPath("userData"), "compile-cache"));
  } catch {
    /* A read-only cache must not prevent startup. */
  }
}
void relaunchForOverlayPlacement().then((relaunching) => {
  if (!relaunching) require("./main.cjs");
});
