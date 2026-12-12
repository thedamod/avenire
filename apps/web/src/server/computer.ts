import { CloudBoxes } from "@avenire/cloud/cloud-box";
import { attempt, decodeBase64 } from "@avenire/cloud/daytona";
import type { UserId } from "@avenire/contracts";
import { Database } from "@avenire/database/client";
import { cloudRun } from "@avenire/database/schema";
import { and, eq, gt, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { HttpRequestError } from "./http.ts";

const unavailable = () =>
  new HttpRequestError({ status: 404, message: "No live desktop for this run." });

export const desktopFrame = Effect.fn("Computer.desktopFrame")(function* (
  userId: UserId,
  runId: string,
) {
  const db = yield* Database;
  const boxes = yield* CloudBoxes;
  const active = () =>
    db.use(async (client) => {
      const [run] = await client
        .select({ sandboxId: cloudRun.sandboxId, lease: cloudRun.leasedBy })
        .from(cloudRun)
        .where(
          and(
            eq(cloudRun.id, runId),
            eq(cloudRun.userId, userId),
            eq(cloudRun.status, "running"),
            gt(cloudRun.leaseExpiresAt, sql`now()`),
          ),
        );
      return run;
    });
  const before = yield* active();
  if (!before?.sandboxId || !before.lease) return yield* unavailable();
  const box = yield* boxes.running(userId);
  if (Option.isNone(box) || box.value.id !== before.sandboxId || box.value.userId !== userId)
    return yield* unavailable();
  const frame = yield* attempt("viewDesktop", () =>
    box.value.sandbox.computerUse.screenshot.takeCompressed({ scale: 0.65, format: "png" }),
  );
  // A persistent desktop can be reassigned during the provider request.
  const after = yield* active();
  if (!frame.screenshot || after?.sandboxId !== before.sandboxId || after.lease !== before.lease)
    return yield* unavailable();
  return new Response(Buffer.from(decodeBase64(frame.screenshot)), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
