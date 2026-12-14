import type { CapturePosition, FileId } from "@avenire/contracts";
import type { AvenireDesktopBridge } from "@avenire/desktop/bridge";

import { portableReopen, type ReopenFile } from "@avenire/client-logic/sources";
/** The library viewer at the captured spot: `/sources/<id>?page=4` or `?t=90`. */
export function libraryHref(fileId: FileId, position?: CapturePosition): string {
  if (position?.pdfPage) return `/sources/${fileId}?page=${position.pdfPage}`;
  if (position?.mediaSec !== undefined)
    return `/sources/${fileId}?t=${Math.floor(position.mediaSec)}`;
  return `/sources/${fileId}`;
}

export type BrowserReopen =
  | { readonly _tag: "OpenUrl"; readonly url: string }
  | { readonly _tag: "OpenInLibrary"; readonly href: string };

/** The first plan a web page (no extension, no desktop) can run for this file. */
export function browserReopen(file: ReopenFile): BrowserReopen {
  const plan = portableReopen(file);
  return plan._tag === "OpenUrl"
    ? plan
    : { _tag: "OpenInLibrary", href: libraryHref(file.id, plan.position) };
}

export interface ReopenEnv {
  /** The desktop shell's bridge; absent in a browser. */
  readonly bridge?: Pick<AvenireDesktopBridge, "reopen"> | undefined;
  readonly open: (url: string) => void;
  readonly navigate: (href: string) => void;
  readonly notify: (message: string) => void;
  /** Records the `opened` file event for a reopen the desktop didn't run itself. */
  readonly opened: (fileId: FileId) => void;
  /** The stored bytes, when the caller has them: opened instead of the library viewer. */
  readonly stored?: string | undefined;
  /** The pathname, so a reopen into the viewer already on screen does nothing. */
  readonly pathname?: string | undefined;
}

export const REOPEN_CHANGED = "Changed since you captured it";
export const REOPEN_MISSING = "Couldn't find it on this computer";

/**
 * "Open original": the desktop reopens where the student left it (their tab, their app, their
 * file) and records the event itself; a browser runs the first plan it can.
 */
export async function reopenFile(file: ReopenFile, env: ReopenEnv): Promise<void> {
  if (env.bridge && file.origin) {
    const result = await env.bridge.reopen(file.id).catch(() => ({ ok: false, note: "missing" }));
    if (result.ok) {
      if (result.note === "changed-since-capture") env.notify(REOPEN_CHANGED);
      return;
    }
    // A file from another computer quietly opens the library copy; "Saved on …" already says why.
    if (file.origin._tag === "LocalFile" && result.note === "missing") env.notify(REOPEN_MISSING);
  }
  const plan = browserReopen(file);
  if (plan._tag === "OpenUrl") {
    env.open(plan.url);
    env.opened(file.id);
  } else if (env.stored) env.open(env.stored);
  else if (env.pathname !== plan.href.split("?")[0]) env.navigate(plan.href);
}
