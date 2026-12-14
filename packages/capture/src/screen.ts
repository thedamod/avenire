import { ScreenSharingPermission, ScreenSharingPermissionPath } from "@avenire/contracts";
import * as Schema from "effect/Schema";

/** Recheck against the session that will send the frame. Never cache a previous grant. */
export async function screenSharingPermission(
  transport: { fetch(url: string, init: RequestInit): Promise<Response> },
  appUrl: string,
  owner: string | undefined,
  mobile?: { headers: HeadersInit; sessionId: string; signal: AbortSignal },
): Promise<ScreenSharingPermission> {
  if (!owner) throw new Error("Sign in before sharing your screen.");
  const response = await transport.fetch(
    mobile
      ? appUrl + ScreenSharingPermissionPath
      : new URL(ScreenSharingPermissionPath, appUrl).href,
    {
      ...(mobile ? { headers: mobile.headers } : {}),
      credentials: mobile ? "omit" : "include",
      redirect: "error",
      cache: "no-store",
      signal: mobile?.signal ?? AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw new Error("Could not verify screen-sharing permission.");
  const permission = Schema.decodeUnknownSync(ScreenSharingPermission)(await response.json());
  if (
    permission.userId !== owner ||
    !permission.sessionId ||
    (mobile && permission.sessionId !== mobile.sessionId)
  )
    throw new Error(
      mobile ? "Your account changed. Open Ava again." : "Your account changed. Reopen the prompt.",
    );
  return permission;
}
