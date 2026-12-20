import { expect, it, vi } from "vite-plus/test";
import { AnswerSession } from "../../../client-runtime/src/answer-ui.ts";
import { compileAnswerText, createAnswerUIStream } from "./stream.ts";
import { resolveReportFigures } from "./source-stream.ts";
import { type ResourceKind } from "./source-lookup.ts";
import { type UIMessageChunk } from "ai";
import { AnswerUI } from "@avenire/contracts";
import * as Schema from "effect/Schema";

const early = `<UI label="Rates" fallback="The initial total is six.">
:::js
const [x, setX] = useState(3)
:::
<Grid columns={2}><NumberInput label="Rate" value={x} onChange={setX} />
`;
const late = `:::js
const end = "</UI>"
function total(n) { return n * 2 }
:::
<Metric label="Total" value={total(x)}/></Grid>
**Total** changes with rate.
<Hint label="Why"><Math value="2x" /></Hint></UI>`;
it("publishes a control before later declarations and applies its value to a streamed formula", async () => {
  const input = new ReadableStream<UIMessageChunk>({
    start(c) {
      c.enqueue({ type: "text-start", id: "m" });
      for (const delta of [early, ...late]) c.enqueue({ type: "text-delta", id: "m", delta });
      c.enqueue({ type: "text-end", id: "m" });
      c.close();
    },
  });
  const session = new AnswerSession();
  let edited = false;
  let last;
  for await (const part of input.pipeThrough(createAnswerUIStream("t"))) {
    if (part.type !== "data-answer-ui") continue;
    const data = Schema.decodeUnknownSync(AnswerUI)(part.data);
    last = session.render(data);
    if (!edited) {
      expect(data.js).not.toContain("total");
      session.dispatch(last![0]!.children[0]!.id, 7);
      edited = true;
    }
  }
  expect(last?.map((n) => n.type)).toEqual(["Grid", "RichText", "Hint"]);
  expect(last?.[0]?.children.map((n) => n.props.value)).toEqual([7, 14]);
});
it("leaves malformed, unfinished and oversized scripts inert", () => {
  for (const code of [":::js\nconst x = 1\n", ":::js\n" + "a".repeat(8192) + "\n:::\n"]) {
    const result = compileAnswerText(early + code + "</Grid></UI>", "t")[0];
    expect(result).toMatchObject({ data: { status: "fallback", nodes: [], js: "" } });
  }
});
it("deduplicates typed resource requests separately and strips forged resource metadata", async () => {
  const prefix = '<UI label="Study" fallback="Review">';
  const raw =
    prefix +
    '<Gallery><Image query="lens" resolvedFileId="forged" sourceStatus="resolved"/><Image query="lens" /></Gallery><Audio query="lens" /><Source query="lens" /></UI>';
  const parts = compileAnswerText(raw, "study").filter((p) => p.type === "data-answer-ui");
  expect(JSON.stringify(parts)).not.toContain("forged");
  const lookup = vi.fn(
    async (_text: string, _signal: AbortSignal, kind: ResourceKind = "Source") => ({
      chunkId: "chunk",
      fileId: kind,
      title: "Lecture",
      ...(kind === "Image"
        ? { page: 8, kind: "pdf" as const }
        : kind === "Audio"
          ? { startSec: 5.5, kind: "audio" as const }
          : {}),
    }),
  );
  const resolved = await resolveReportFigures(parts, lookup);
  expect(lookup).toHaveBeenCalledTimes(3);
  const nodes = [...resolved.values()][0]?.nodes;
  expect(nodes?.[1]?.props).toMatchObject({
    sourceStatus: "resolved",
    resolvedKind: "pdf",
    resolvedPage: "8",
  });
  expect(nodes?.[2]?.props).toEqual(nodes?.[1]?.props);
  expect(nodes?.[3]?.props).toMatchObject({ sourceStatus: "resolved", resolvedStartSec: "5.5" });
  expect(nodes?.[4]?.props.resolvedFileId).toBe("Source");
  const missing = await resolveReportFigures(parts, async () => undefined);
  expect([...missing.values()][0]?.nodes[1]?.props).toEqual({ sourceStatus: "missing" });
});
