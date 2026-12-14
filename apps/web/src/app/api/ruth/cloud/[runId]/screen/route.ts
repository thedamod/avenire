import { CloudBoxesLive } from "@avenire/cloud/cloud-box";
import { DaytonaClientLive } from "@avenire/cloud/daytona";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { domainRuntime, CloudServicesLive } from "~/server/applicationRuntime";
import { desktopFrame } from "~/server/computer";
import { requireUser } from "~/server/session";

export const runtime = "nodejs";
const computer = domainRuntime(
  Layer.mergeAll(CloudServicesLive, CloudBoxesLive.pipe(Layer.provide(DaytonaClientLive))),
);
export const GET = (request: Request, context: { params: Promise<{ runId: string }> }) =>
  computer.runRoute(
    Effect.gen(function* () {
      const userId = yield* requireUser(request);
      const { runId } = yield* Effect.promise(() => context.params);
      return yield* desktopFrame(userId, runId);
    }),
  );
