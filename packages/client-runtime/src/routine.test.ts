import { describe, expect, it } from "vite-plus/test";
import { CloudTaskId, FileId, type CloudTaskInput, type CloudTask } from "@avenire/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import { AvenireClient, type AvenireRpcClient } from "./rpc.ts";
import { readTaskOutputs, writeTaskOutputs, routineDraft, routineForm } from "./routine.ts";

it("requires a complete clock time when editing the ready-by field", () => {
  const draft = routineDraft(undefined, "Recap");
  for (const readyBy of ["", "24:00", "12:60"]) {
    expect(routineForm({ ...draft, readyBy }, "ava").valid).toBe(false);
  }
  expect(routineForm({ ...draft, readyBy: "00:07" }, "ava").valid).toBe(true);
});

describe("scheduled task output choices", () => {
  it("round trips choices through the saved task prompt", () => {
    const saved = writeTaskOutputs("Use the wording in my notes.", ["Summary", "Quiz"]);
    expect(saved).toBe("Use the wording in my notes.\n\nRequested outputs: Summary, Quiz.");
    expect(readTaskOutputs(saved)).toEqual({
      instructions: "Use the wording in my notes.",
      outputs: ["Summary", "Quiz"],
    });
  });
  it("preserves legacy instructions and unrecognized output text", () => {
    for (const prompt of [
      "Make a diagram.",
      "Notes\n\nRequested outputs: Essay.",
      "Requested outputs: Summary.\nKeep this text.",
    ]) {
      expect(readTaskOutputs(prompt)).toEqual({ instructions: prompt, outputs: [] });
    }
  });
  it("can remove choices on edit without leaving the old request in the prompt", () => {
    const parsed = readTaskOutputs("Use my notes.\n\nRequested outputs: Quiz.");
    expect(writeTaskOutputs(parsed.instructions, [])).toBe("Use my notes.");
  });
  it("supports a task whose brief is entirely output choices", () => {
    expect(readTaskOutputs(writeTaskOutputs("", ["Diagram"]))).toEqual({
      instructions: "",
      outputs: ["Diagram"],
    });
  });
});

it("creates a delegated routine and keeps custom timing and files on a title-only edit", async () => {
  const api = ManagedRuntime.make(
    Layer.succeed(AvenireClient, {
      "cloud.createTask": (input: CloudTaskInput) =>
        Effect.succeed({ ...input, id: CloudTaskId.make("routine") }),
      "cloud.updateTask": ({ patch }: { patch: Partial<CloudTask> }) => Effect.succeed(patch),
    } as unknown as AvenireRpcClient),
  );
  try {
    const draft = routineDraft(undefined, "Compare notes. Cite sources.");
    draft.delegate = "researcher";
    draft.outputs = ["Quiz"];
    const created = await routineForm(draft, "ava").save(api, "packages");
    expect(created).toMatchObject({
      title: "Compare notes",
      delegateTo: "researcher",
      botId: "ava",
      network: "packages",
      prompt: "Compare notes. Cite sources.\n\nRequested outputs: Quiz.",
    });
    const task: CloudTask = {
      ...created,
      schedule: { _tag: "cron", expression: "30 3 * * 2,4" },
      timeZone: "Asia/Kolkata",
      preHydration: [{ selector: { explicit: { fileIds: [FileId.make("paper")] } } }],
    };
    const edit = { ...routineDraft(task), title: "New title" };
    const patch = await routineForm(edit, "ava", undefined, task).save(api);
    expect(patch).toMatchObject({
      schedule: task.schedule,
      timeZone: task.timeZone,
      preHydration: task.preHydration,
      title: edit.title,
      prompt: task.prompt,
      delegateTo: task.delegateTo,
    });
    expect(patch).not.toHaveProperty("network");
  } finally {
    await api.dispose();
  }
});
