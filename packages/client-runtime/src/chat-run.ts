import { RUTH_CHAT_RUN_HEADER } from "@avenire/contracts";

export function trackChatRun(fetchChat: typeof fetch = globalThis.fetch) {
  let current: Promise<{ url: string; init: RequestInit; runId: string | null }> | undefined;
  const send: typeof fetch = (url, init) => {
    const response = fetchChat(url, init);
    if (typeof url === "string" && init?.method === "POST") {
      current = response.then(
        (result) => ({ url, init, runId: result.headers.get(RUTH_CHAT_RUN_HEADER) }),
        () => ({ url, init, runId: null }),
      );
    }
    return response;
  };
  return {
    fetch: send,
    cancel: async () => {
      const run = await current;
      if (!run?.runId) return;
      const headers = new Headers(run.init.headers);
      headers.set("content-type", "application/json");
      const response = await fetchChat(run.url, {
        method: "DELETE",
        credentials: run.init.credentials ?? "same-origin",
        headers,
        body: JSON.stringify({ runId: run.runId }),
      });
      if (!response.ok && response.status !== 404) throw new Error("Could not stop the chat turn.");
    },
  };
}
