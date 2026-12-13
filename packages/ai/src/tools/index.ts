/**
 * The shape of Ruth's tools: descriptions and input/output schemas, without the
 * server-side `execute` (see `ruth.ts`, `skills.ts`). Kept free of server
 * dependencies so clients can derive their message types from it.
 */
import { ChatBot, PageContext, RoutineRequest } from "@avenire/contracts";
import { ruthKitSpecs, ruthSandboxSpecs } from "./specs.ts";
import { tool } from "ai";
import * as Schema from "effect/Schema";

import { standardSchema } from "./schema.ts";

export const PageContextResult = Schema.Struct({
  ...PageContext.fields,
  runtime: Schema.Struct({
    version: Schema.String,
    kits: Schema.Array(Schema.String),
    capabilities: Schema.Array(Schema.String),
    sourceRoot: Schema.String,
  }),
  budgets: Schema.Struct({
    maxSourceBytes: Schema.Int,
    maxInlineSourceBytes: Schema.Int,
    frameBudgetMs: Schema.Number,
  }),
  existingVisuals: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
});
export type PageContextResult = typeof PageContextResult.Type;

export const getPageContextSpec = {
  description:
    "Describe the page an inline visual will render into: surface, platform, width, colour " +
    "scheme, theme tokens, fonts, available runtime kits, budgets and visuals already in this " +
    "thread. Call this before render_widget.",
  inputSchema: standardSchema(Schema.Struct({ purpose: Schema.optionalKey(Schema.String) })),
  outputSchema: standardSchema(PageContextResult),
};

export const specialistTaskSpec = (stop: boolean) => ({
  description: stop
    ? "Stop your own delegated task and its descendants when the user cancels it."
    : "Read the current status and result of your own delegated task by run ID.",
  inputSchema: standardSchema(Schema.Struct({ runId: Schema.NonEmptyString })),
  outputSchema: standardSchema(
    Schema.Struct({
      threadId: Schema.String,
      status: Schema.String,
      stopping: Schema.Boolean,
      text: Schema.String,
    }),
  ),
});
export const scheduleRoutineSpec = {
  description:
    "Propose one study routine only when asked to schedule. It needs approval. Use a self-contained prompt. readyBy is local 24-hour HH:mm from 05:00 to 10:59. Work starts two hours earlier. tonight means the next such start, weeknights delivers Mon–Fri. Use captures for the last 24 hours of captures, selection for this conversation’s selected files or notebooks, or none. Never claim success before the tool returns.",
  inputSchema: standardSchema(Schema.Struct(RoutineRequest.fields)),
  outputSchema: standardSchema(Schema.Struct({ taskId: Schema.String, nextRunAt: Schema.String })),
};

export const delegateSpec = {
  description:
    "Hand off a self-contained brief to a listed specialist. Call alone, without asking a question or requesting approval in the same step. Wait for the result before replying.",
  inputSchema: standardSchema(
    Schema.Struct({ botId: ChatBot, brief: Schema.NonEmptyString.check(Schema.isMaxLength(4000)) }),
  ),
  outputSchema: standardSchema(Schema.Struct({ runId: Schema.String, threadId: Schema.String })),
};
export const askUserSpec = {
  description:
    "Ask the user a question and wait for the answer, optionally with choices. Use it only " +
    "when you cannot continue without their input.",
  inputSchema: standardSchema(
    Schema.Struct({
      question: Schema.String,
      choices: Schema.optionalKey(Schema.Array(Schema.String)),
      multiSelect: Schema.optionalKey(Schema.Boolean),
      allowCustom: Schema.Boolean,
    }),
  ),
  outputSchema: standardSchema(Schema.Struct({ answers: Schema.Array(Schema.String) })),
};

export const loadSkillSpec = {
  description:
    "Load skill instructions into context before acting. Ask only for the skills the task " +
    "needs; the system prompt lists them.",
  inputSchema: standardSchema(
    Schema.Struct({
      skills: Schema.NonEmptyArray(Schema.String),
    }),
  ),
  outputSchema: standardSchema(
    Schema.Struct({ skills: Schema.Array(Schema.String), content: Schema.String }),
  ),
};

/** Ruth's toolset as the model and the UI see it; `ask_user` is answered by the client. */
export { computerToolSpecs } from "./computer-specs.ts";
import { computerToolSpecs } from "./computer-specs.ts";
export const ruthToolSpecs = {
  ...computerToolSpecs,
  ...ruthKitSpecs,
  ...ruthSandboxSpecs,
  load_skill: tool(loadSkillSpec),
  get_page_context: tool(getPageContextSpec),
  ask_user: tool(askUserSpec),
  task_status: tool(specialistTaskSpec(false)),
  task_cancel: tool(specialistTaskSpec(true)),
  delegate_specialist: tool(delegateSpec),
  schedule_routine: tool(scheduleRoutineSpec),
};
export type RuthTools = typeof ruthToolSpecs;
