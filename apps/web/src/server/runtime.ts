import { BotOrchestratorLive } from "@avenire/ai/orchestration";
import { DatabaseLive } from "@avenire/database/client";
import * as Layer from "effect/Layer";
import { domainRuntime } from "./applicationRuntime.ts";
import { AuthServicesLive } from "./authRuntime.ts";

const ChatServicesLive = Layer.mergeAll(BotOrchestratorLive, AuthServicesLive).pipe(
  Layer.provide(DatabaseLive),
);
export const { runRoute } = domainRuntime(ChatServicesLive);
