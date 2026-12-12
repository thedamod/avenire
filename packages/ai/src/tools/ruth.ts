/** Bind the shared tool backbone to one request; local tools supply skills and page context. */
import type { RoutineRequest, PageContext, ThreadId, UserId } from "@avenire/contracts";
import type { ChatSandboxes } from "@avenire/cloud/chat-sandbox";
import { WIDGET_THEME_TOKENS } from "@avenire/ui/tokens";
import type { ImageTransport } from "./images.ts";
import { toAiSdkTools } from "./ai-sdk.ts";
import type { AssetStore } from "../outputs/assets.ts";
import type { AgentContext } from "./core.ts";
import { sandboxToolRegistry } from "./sandbox-tools.ts";
import type { RuthKitServices } from "./library.ts";
import { tool, type ToolSet } from "ai";
import type * as Context from "effect/Context";
import {
  scheduleRoutineSpec,
  specialistTaskSpec,
  delegateSpec,
  askUserSpec,
  getPageContextSpec,
  type PageContextResult,
  ruthToolSpecs,
} from "./index.ts";
import { VISUAL_BUDGETS, VISUAL_RUNTIME } from "./page.ts";
import { loadSkillTool } from "./skills.ts";

import { makeComputerRegistry, type ComputerServices } from "./computer.ts";
import { recordingRegistry } from "./recording.ts";
import type { ScreenProfile } from "@avenire/cloud/screen";
import type { WidgetPreview } from "./preview.ts";
export type RuthToolServices =
  | ComputerServices
  | WidgetPreview
  | RuthKitServices
  | ChatSandboxes
  | AssetStore;
export interface RuthTurn {
  readonly scheduleRoutine?:
    | ((input: RoutineRequest, callId: string) => Promise<{ taskId: string; nextRunAt: string }>)
    | undefined;
  readonly manageChild?:
    | ((
        runId: string,
        stop: boolean,
      ) => Promise<{ threadId: string; status: string; stopping: boolean; text: string }>)
    | undefined;
  readonly delegate?:
    | ((
        input: { botId: string; brief: string },
        callId: string,
      ) => Promise<{ runId: string; threadId: string }>)
    | undefined;
  readonly userId: UserId;
  readonly scope?: import("@avenire/contracts").ChatScope | undefined;
  readonly threadId: ThreadId;
  readonly page: PageContext;
  readonly fullAccess: boolean;
  readonly timeZone: string;
  readonly existingVisuals: PageContextResult["existingVisuals"];
}
export const chatToolNames = Object.keys(ruthToolSpecs).filter(
  (name) =>
    ![
      "load_skill",
      "get_page_context",
      "ask_user",
      "schedule_routine",
      "delegate_specialist",
      "task_status",
      "task_cancel",
    ].includes(name),
);
export const createRuthTools = (
  services: Context.Context<RuthToolServices>,
  turn: RuthTurn,
  images?: ImageTransport,
  profile?: ScreenProfile,
) => {
  const ctx: AgentContext = {
    agent: "ruth",
    userId: turn.userId,
    scope: turn.scope,
    threadId: turn.threadId,
    fullAccess: turn.fullAccess,
    timeZone: turn.timeZone,
    page: turn.page,
  };
  const { tools, toolApproval } = toAiSdkTools<RuthToolServices>(
    chatToolNames,
    ctx,
    services,
    {
      ...sandboxToolRegistry,
      ...makeComputerRegistry(profile, 100).registry,
      ...recordingRegistry,
    },
    images,
  );
  const boundTools: ToolSet = {
    ...tools,
    load_skill: loadSkillTool(),
    get_page_context: tool({
      ...getPageContextSpec,
      execute: (): PageContextResult => ({
        ...turn.page,
        themeTokens: {
          ...turn.page.themeTokens,
          ...WIDGET_THEME_TOKENS[turn.page.colorScheme],
        },
        fonts: {
          ...turn.page.fonts,
          mono: WIDGET_THEME_TOKENS[turn.page.colorScheme]["--font-mono"],
        },
        runtime: VISUAL_RUNTIME,
        budgets: VISUAL_BUDGETS,
        existingVisuals: turn.existingVisuals,
      }),
    }),
    ask_user: tool(askUserSpec),
    ...(turn.scheduleRoutine
      ? {
          schedule_routine: tool({
            ...scheduleRoutineSpec,
            needsApproval: true,
            execute: (input, { toolCallId }) => turn.scheduleRoutine!(input, toolCallId),
          }),
        }
      : {}),
    ...(turn.manageChild
      ? {
          task_status: tool({
            ...specialistTaskSpec(false),
            execute: ({ runId }) => turn.manageChild!(runId, false),
          }),
          task_cancel: tool({
            ...specialistTaskSpec(true),
            execute: ({ runId }) => turn.manageChild!(runId, true),
          }),
        }
      : {}),
    ...(turn.delegate
      ? {
          delegate_specialist: tool({
            ...delegateSpec,
            execute: (input, { toolCallId }) => turn.delegate!(input, toolCallId),
          }),
        }
      : {}),
  };
  return { tools: boundTools, toolApproval };
};
