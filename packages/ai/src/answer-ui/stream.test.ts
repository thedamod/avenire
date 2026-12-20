import { createUIMessageStream, type UIMessageChunk } from "ai";
import { describe, expect, it } from "vite-plus/test";
import type { RuthUIMessage } from "../message-types.ts";
import { compileAnswerText, createAnswerUIStream, projectAnswerText } from "./stream.ts";

const fixture = `Launch.

<UI label="Launch angle" fallback="At 30° the range is 35 m.">
:::js
const [angle, setAngle] = useState(30)
:::
<Stack><Slider label="Angle" value={angle} min={0} max={90} step={1} onChange={setAngle} />
<Text>Angle: {angle.toFixed(1)}°</Text></Stack>
</UI>

End.`;

async function collect(chunks: UIMessageChunk[], enabled = true) {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  }).pipeThrough(createAnswerUIStream("reply", enabled));
  const events: UIMessageChunk[] = [];
  for await (const chunk of stream) events.push(chunk);
  return events;
}

async function atSplit(index: number) {
  return collect([
    { type: "text-start", id: "original" },
    { type: "text-delta", id: "original", delta: fixture.slice(0, index) },
    { type: "text-delta", id: "original", delta: fixture.slice(index) },
    { type: "text-end", id: "original" },
  ]);
}

describe("answer UI compiler", () => {
  it("compiles the same final program at every split point", async () => {
    const expected = compileAnswerText(fixture, "whole")[1];
    if (expected?.type !== "data-answer-ui") throw new Error("Missing answer region");
    for (let index = 0; index <= fixture.length; index++) {
      const events = await atSplit(index);
      const last = events.filter((chunk) => chunk.type === "data-answer-ui").at(-1);
      expect(last && "data" in last ? last.data : undefined).toMatchObject({
        status: "ready",
        js: expected.data.js,
        nodes: expected.data.nodes,
      });
      expect(
        events.flatMap((chunk) => (chunk.type === "text-delta" ? [chunk.delta] : [])).join(""),
      ).toBe("Launch.\n\n\n\nEnd.");
    }
  });

  it("emits the slider before the region closes and stores the same final snapshot", async () => {
    const events = await atSplit(fixture.indexOf("<Text>"));
    const states = events.filter((event) => event.type === "data-answer-ui");
    expect(states[0] && "data" in states[0] ? states[0].data : undefined).toMatchObject({
      status: "streaming",
      nodes: expect.arrayContaining([expect.objectContaining({ type: "Slider" })]),
    });
    let stored: RuthUIMessage | undefined;
    const stream = createUIMessageStream<RuthUIMessage>({
      onEnd: ({ responseMessage }) => {
        stored = responseMessage;
      },
      execute: ({ writer }) => {
        for (const event of events) writer.write(event as Parameters<typeof writer.write>[0]);
      },
    });
    for await (const _ of stream) {
      // Consuming the stream applies SDK reconciliation.
    }
    expect(stored?.parts.filter((part) => part.type === "data-answer-ui")).toEqual([states.at(-1)]);
  });

  it("projects fallbacks and preserves fenced examples on legacy clients", () => {
    expect(projectAnswerText(fixture)).toContain("At 30° the range is 35 m.");
    const fence = "```jsx\n" + fixture + "\n```";
    expect(projectAnswerText(fence)).toBe(fence);
  });

  it("ignores a fragmented closing marker inside a quoted attribute", async () => {
    const events = await collect([
      { type: "text-start", id: "original" },
      { type: "text-delta", id: "original", delta: '<UI label="Math" fallback="Try </UI>' },
      {
        type: "text-delta",
        id: "original",
        delta: ' literally"><Text value="Hello" /></UI>\nDone',
      },
      { type: "text-end", id: "original" },
    ]);
    expect(events[0]).toMatchObject({
      type: "data-answer-ui",
      data: { status: "ready", fallback: "Try </UI> literally" },
    });
    expect(events[2]).toMatchObject({ type: "text-delta", delta: "\nDone" });
  });

  it("preserves prose after discarding a region that exceeds the source limit", () => {
    expect(
      projectAnswerText(
        '<UI label="Large" fallback="Try a smaller answer.">' + " ".repeat(35_000) + "</UI>\nDone",
      ),
    ).toBe("\n\nTry a smaller answer.\n\n\nDone");
  });

  it("falls back when a response aborts with an unfinished region", async () => {
    const events = await collect([
      { type: "text-start", id: "original" },
      { type: "text-delta", id: "original", delta: fixture.slice(0, fixture.indexOf("<Text>")) },
      { type: "abort" },
    ]);
    expect(events.at(-2)).toMatchObject({
      type: "data-answer-ui",
      data: { status: "fallback", nodes: [] },
    });
    expect(events.at(-1)).toEqual({ type: "abort" });
  });
});

it.each([
  "<Line />",
  "<Diagram><Slider /></Diagram>",
  "<Button>Text</Button>",
  "<Plot><Circle /></Plot>",
])("rejects invalid element placement in %s", (body) => {
  expect(compileAnswerText(`<UI fallback="Summary">${body}</UI>`, "m")).toMatchObject([
    {
      type: "data-answer-ui",
      data: { status: "fallback", fallback: "Summary", nodes: [], js: "" },
    },
  ]);
});

it("preserves an explicit literal state group and ignores computed names", () => {
  expect(
    compileAnswerText(
      '<UI stateGroup="trial"><Text value="A" /></UI>\n<UI stateGroup={other}><Text value="B" /></UI>',
      "answer",
    )
      .filter((part) => part.type === "data-answer-ui")
      .map((part) => part.data.stateGroup),
  ).toEqual(["trial", undefined]);
});

it("can disable new UI regions without exposing source or changing surrounding prose", async () => {
  const events = await collect(
    [
      { type: "text-start", id: "a" },
      { type: "text-delta", id: "a", delta: fixture },
      { type: "text-end", id: "a" },
    ],
    false,
  );
  expect(events.some((chunk) => chunk.type === "data-answer-ui")).toBe(false);
  expect(
    events.flatMap((chunk) => (chunk.type === "text-delta" ? [chunk.delta] : [])).join(""),
  ).toBe(projectAnswerText(fixture));
});
