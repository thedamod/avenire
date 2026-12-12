import * as Schema from "effect/Schema";

export const BotId = Schema.NonEmptyString.pipe(Schema.brand("BotId"));
export type BotId = typeof BotId.Type;
export const AVA_BOT_ID = BotId.make("ava");

/** Public creation accepts only identities with a registered chat and Cloud policy. */
export const ChatBot = Schema.Literals(["ava", "researcher"]);
export type ChatBot = typeof ChatBot.Type;
export const isChatBot = Schema.is(ChatBot);

export const BotRunId = Schema.NonEmptyString.pipe(Schema.brand("BotRunId"));
export type BotRunId = typeof BotRunId.Type;

export const BotRunStatus = Schema.Literals([
  "queued",
  "running",
  "waiting-for-children",
  "needs-input",
  "completed",
  "failed",
  "interrupted",
  "cancelled",
]);
export type BotRunStatus = typeof BotRunStatus.Type;

export const BotRunResult = Schema.Struct({
  runId: BotRunId,
  botId: BotId,
  status: Schema.Literals(["completed", "failed", "interrupted", "cancelled"]),
  text: Schema.String,
});
export type BotRunResult = typeof BotRunResult.Type;
