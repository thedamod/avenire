import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import {
  BotId,
  CloudRunId,
  CloudTaskId,
  CreateThreadRequest,
  ThreadId,
  type CloudRun,
  type RuthThread,
} from "@avenire/contracts";
import { botActivity, botFor } from "./bots.ts";

const chat: RuthThread = {
  id: ThreadId.make("default"),
  kind: "chat",
  title: "Cooling lab",
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  preview: null,
  folderId: null,
  fullAccess: false,
  lastMessageAt: null,
};
const run: CloudRun = {
  id: CloudRunId.make("abc"),
  taskId: CloudTaskId.make("test"),
  taskTitle: "Check readings",
  scheduledFor: "2026-01-04",
  status: "running",
  attempt: 1,
  summary: null,
  folderId: null,
  reportMessageId: null,
  startHere: null,
  startedAt: null,
  finishedAt: null,
  error: null,
  assets: [],
  botId: BotId.make("researcher"),
};

describe("bot navigation", () => {
  it("allows only registered bot IDs on new threads", () => {
    const accepts = Schema.is(CreateThreadRequest);
    expect(accepts({})).toBe(true);
    expect(accepts({ botId: "researcher" })).toBe(true);
    expect(accepts({ botId: "unregistered" })).toBe(false);
  });
  it("separates direct chats from Cloud reports and preserves legacy Ava chats", () => {
    const threads = [
      chat,
      { ...chat, kind: "ruth-cloud" as const },
      { ...chat, id: ThreadId.make("second"), botId: BotId.make("researcher") },
    ];
    const ava = botActivity(botFor(), threads, [], [run]);
    expect(ava.chats).toEqual([chat]);
    expect(ava.active).toBeUndefined();
    const researcher = botActivity(botFor("researcher"), threads, [], [run]);
    expect(researcher.active).toBe(run);
    expect(researcher.history.map((item) => item.kind)).toEqual(["run", "chat"]);
  });
});
