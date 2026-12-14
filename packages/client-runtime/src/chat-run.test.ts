import { RUTH_CHAT_RUN_HEADER } from "@avenire/contracts";
import { expect, it } from "@effect/vitest";
import { trackChatRun } from "./chat-run.ts";

it("waits for the current send's receipt before requesting cancellation", async () => {
  const calls: RequestInit[] = [];
  const { promise, resolve } = Promise.withResolvers<Response>();
  const tracked = trackChatRun(async (_url, init) => {
    calls.push(init ?? {});
    return init?.method === "POST" ? promise : new Response(null, { status: 204 });
  });
  const opened = tracked.fetch("/api/ruth/chat", {
    method: "POST",
    credentials: "omit",
    headers: { Cookie: "fixture=1" },
  });
  const stopped = tracked.cancel();
  expect(calls).toHaveLength(1);
  resolve(new Response(null, { headers: { [RUTH_CHAT_RUN_HEADER]: "server-run" } }));
  await Promise.all([opened, stopped]);
  expect(calls[1]).toMatchObject({
    method: "DELETE",
    credentials: "omit",
    body: '{"runId":"server-run"}',
  });
  expect(new Headers(calls[1]?.headers).get("cookie")).toBe("fixture=1");
});
