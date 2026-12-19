import type { UIMessageChunk } from "ai";
import { describe, expect, it, vi } from "vite-plus/test";
import type { ResolvedAnswerSource } from "./source-lookup.ts";
import { enrichAnswerUISources } from "./source-stream.ts";
import { createAnswerUIStream } from "./stream.ts";

const open = '<UI label="Example" fallback="Original explanation.">\n';
const source =
  '<Source query="orbital mechanics" chunkId="existing" resolvedFileId="spoof" resolvedTitle="spoof" sourceStatus="resolved" />';

function modelStream() {
  let controller!: ReadableStreamDefaultController<UIMessageChunk>;
  const readable = new ReadableStream<UIMessageChunk>({
    start(value) {
      controller = value;
    },
  }).pipeThrough(createAnswerUIStream("reply"));
  return { readable, controller };
}

describe("answer source enrichment", () => {
  it("emits loading immediately, carries on streaming, and replaces the same source on resolution", async () => {
    const { readable, controller } = modelStream();
    const response = Promise.withResolvers<ResolvedAnswerSource | undefined>();
    const resolve = vi.fn(() => response.promise);
    const reader = enrichAnswerUISources(readable, resolve).getReader();

    controller.enqueue({ type: "text-start", id: "original" });
    controller.enqueue({ type: "text-delta", id: "original", delta: open + source });
    const { value: pending } = await reader.read();
    expect(pending).toMatchObject({
      type: "data-answer-ui",
      data: {
        status: "streaming",
        revision: 0,
        nodes: [{ props: { chunkId: "existing", sourceStatus: "loading" } }],
      },
    });
    expect(JSON.stringify(pending)).not.toContain("spoof");

    controller.enqueue({ type: "text-delta", id: "original", delta: "\n</UI>\n\nMore." });
    const { value: ready } = await reader.read();
    expect(ready).toMatchObject({ data: { status: "ready", revision: 1 } });
    expect((await reader.read()).value?.type).toBe("text-start");
    expect((await reader.read()).value).toMatchObject({ type: "text-delta", delta: "\n\nMore." });

    response.resolve({ chunkId: "grounded", fileId: "allowed", title: "Class notes", page: 4 });
    const { value: enriched } = await reader.read();
    expect(enriched).toMatchObject({
      type: "data-answer-ui",
      id: pending && "id" in pending ? pending.id : undefined,
      data: {
        status: "ready",
        revision: 2,
        nodes: [
          {
            props: {
              chunkId: "grounded",
              sourceStatus: "resolved",
              resolvedTitle: "Class notes",
              resolvedPage: "4",
              resolvedFileId: "allowed",
            },
          },
        ],
      },
    });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith("orbital mechanics", expect.any(AbortSignal));

    controller.enqueue({ type: "finish" });
    controller.close();
    expect((await reader.read()).value?.type).toBe("text-end");
    expect((await reader.read()).value?.type).toBe("finish");
    expect((await reader.read()).done).toBe(true);
  });

  it("bounds unique lookups and preserves the authored chunk when search misses", async () => {
    const { readable, controller } = modelStream();
    const resolve = vi.fn(async () => undefined);
    const enriched = enrichAnswerUISources(readable, resolve);
    const queries = Array.from(
      { length: 7 },
      (_, index) => `<Source query="term ${index}" chunkId="c${index}" />`,
    );
    controller.enqueue({ type: "text-start", id: "original" });
    controller.enqueue({
      type: "text-delta",
      id: "original",
      delta: open + queries.join("\n") + "\n</UI>",
    });
    controller.enqueue({ type: "finish" });
    controller.close();
    const events = [];
    for await (const event of enriched) events.push(event);
    expect(resolve).toHaveBeenCalledTimes(4);
    expect(events.at(-2)).toMatchObject({
      data: {
        nodes: queries.map((_, index) => ({
          props: { sourceStatus: "missing", chunkId: `c${index}` },
        })),
      },
    });
    expect(events.at(-1)?.type).toBe("finish");
  });

  it("settles a timed-out lookup before delivering the finish event", async () => {
    vi.useFakeTimers();
    try {
      const { readable, controller } = modelStream();
      const requested = Promise.withResolvers<AbortSignal>();
      const reader = enrichAnswerUISources(readable, async (_, signal) => {
        requested.resolve(signal);
        return new Promise(() => {});
      }).getReader();
      controller.enqueue({ type: "text-start", id: "original" });
      controller.enqueue({ type: "text-delta", id: "original", delta: open + source + "\n</UI>" });
      controller.enqueue({ type: "finish" });
      controller.close();
      expect((await reader.read()).value).toMatchObject({
        data: { nodes: [{ props: { sourceStatus: "loading" } }] },
      });
      const signal = await requested.promise;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(signal.aborted).toBe(true);
      expect((await reader.read()).value).toMatchObject({
        data: { nodes: [{ props: { sourceStatus: "missing" } }] },
      });
      expect((await reader.read()).value?.type).toBe("finish");
      expect((await reader.read()).done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels pending lookup work when the client disconnects", async () => {
    const { readable, controller } = modelStream();
    const requested = Promise.withResolvers<AbortSignal>();
    const reader = enrichAnswerUISources(readable, async (_, signal) => {
      requested.resolve(signal);
      return new Promise(() => {});
    }).getReader();
    controller.enqueue({ type: "text-start", id: "original" });
    controller.enqueue({ type: "text-delta", id: "original", delta: open + source });
    await reader.read();
    const signal = await requested.promise;
    await reader.cancel();
    expect(signal.aborted).toBe(true);
  });
});
