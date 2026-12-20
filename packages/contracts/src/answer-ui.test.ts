import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { AnswerUI } from "./answer-ui.ts";

const snapshot: AnswerUI = {
  version: 1,
  regionId: "r1",
  revision: 2,
  label: "Growth",
  status: "ready",
  fallback: "The value doubles.",
  js: "const n = 2",
  nodes: [
    { id: "n1", parent: null, type: "Metric", props: { value: { expr: "n * 2" }, label: "Total" } },
  ],
};
it("round-trips stored UI snapshots", () => {
  const encoded = Schema.encodeSync(AnswerUI)(snapshot);
  expect(Schema.decodeUnknownSync(AnswerUI)(JSON.parse(JSON.stringify(encoded)))).toEqual(snapshot);
});
it.each([
  { version: 2 },
  { revision: -1 },
  { revision: 1.5 },
  { status: "unknown" },
  { js: "x".repeat(8193) },
  { nodes: Array(129).fill(snapshot.nodes[0]) },
  { nodes: [{ ...snapshot.nodes[0], type: "iframe" }] },
  { nodes: [{ ...snapshot.nodes[0], props: { value: { expr: "x".repeat(2049) } } }] },
])("rejects out of contract answer data %#", (patch) => {
  expect(Schema.is(AnswerUI)({ ...snapshot, ...patch })).toBe(false);
});
