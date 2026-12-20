import { expect, it, vi } from "vite-plus/test";
import {
  answerDraft,
  answerProgressKey,
  connectAnswerProgress,
  forgetAnswerProgress,
} from "./answer-host.ts";
import { AnswerSessions } from "./answer-ui.ts";
import type { AnswerUI } from "@avenire/contracts";

const data: AnswerUI = {
  version: 1,
  status: "ready",
  revision: 0,
  label: "Review",
  fallback: "Review",
  regionId: "a",
  js: "const [done, setDone] = useState(false)",
  nodes: [
    {
      id: "check",
      type: "Checkbox",
      parent: null,
      props: { value: { expr: "done" }, onChange: { expr: "setDone" } },
    },
  ],
};
function mounted() {
  const sessions = new AnswerSessions();
  const ui = sessions.forRegion("msg", "a");
  const read = () => ui.render(data)?.[0]?.props.value;
  expect(read()).toBe(false);
  return { sessions, ui, read };
}
it("restores a checked answer only in the same account and thread", async () => {
  const records = new Map<string, string>();
  const storage = {
    read: (k: string) => records.get(k) ?? null,
    write: (k: string, v: string) => {
      records.set(k, v);
    },
  };
  const key = answerProgressKey("m.a", "x-y");
  const start = mounted();
  const fail = vi.fn();
  const connection = connectAnswerProgress(start.sessions, key, storage, fail);
  start.ui.dispatch("check", true);
  connection.dispose();
  for (const [owner, thread, expected] of [
    ["m.a", "x-y", true],
    ["m", "a.x-y", false],
    ["m.a", "x", false],
  ] as const) {
    const next = mounted();
    const progress = connectAnswerProgress(
      next.sessions,
      answerProgressKey(owner, thread),
      storage,
      fail,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(next.read()).toBe(expected);
    progress.dispose();
  }
  expect(fail).not.toHaveBeenCalled();
});
it("does not replace newer gestures with a late load or publish after disposal", async () => {
  const pending = Promise.withResolvers<string>();
  const first = mounted();
  first.ui.dispatch("check", true);
  const next = mounted();
  const write = vi.fn();
  const progress = connectAnswerProgress(
    next.sessions,
    "late",
    { read: () => pending.promise, write },
    vi.fn(),
  );
  next.ui.dispatch("check", true);
  next.ui.dispatch("check", false);
  pending.resolve(first.sessions.dump());
  await pending.promise;
  expect(next.read()).toBe(false);
  progress.dispose();
  next.ui.dispatch("check", true);
  progress.flush();
  expect(write).toHaveBeenCalledTimes(1);
});
it("offers only reviewable follow-up drafts", () => {
  expect(answerDraft("save", "Notes")).toContain("new note");
  expect(answerDraft("ask", " Trial? ")).toBe("Trial?");
  expect(answerDraft("insert", "Notes")).toContain("which note");
  expect(answerDraft("compare", "A and B")).toContain("A and B");
  expect(answerDraft("delete", "any")).toBeNull();
  expect(answerDraft("save", " ")).toBeNull();
  expect(answerDraft("ask", "x".repeat(2049))).toBeNull();
});
it("saves a gesture made while account settings were still loading", async () => {
  const saved = mounted();
  saved.ui.dispatch("check", true);
  saved.ui.dispatch("check", false);
  const next = mounted();
  next.ui.dispatch("check", true);
  const write = vi.fn();
  const progress = connectAnswerProgress(
    next.sessions,
    "early",
    { read: () => saved.sessions.dump(), write },
    vi.fn(),
  );
  await Promise.resolve();
  expect(next.read()).toBe(true);
  progress.dispose();
  expect(write).toHaveBeenCalledWith("early", next.sessions.dump());
});

it("removes a deleted thread after its last in-flight write", async () => {
  const next = mounted();
  const pending = Promise.withResolvers<void>();
  const remove = vi.fn();
  const progress = connectAnswerProgress(
    next.sessions,
    "deleted",
    { read: () => null, write: () => pending.promise },
    vi.fn(),
  );
  next.ui.dispatch("check", true);
  progress.flush();
  const done = forgetAnswerProgress("deleted", remove);
  expect(remove).not.toHaveBeenCalled();
  pending.resolve();
  await done;
  expect(remove).toHaveBeenCalledWith("deleted");
});
