import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { AnswerSessions } from "../../../client-runtime/src/answer-ui.ts";
import { compileAnswerText } from "./stream.ts";

// Unedited output from the isolated reservoir challenge. Enumerate independent
// physical windows rather than using the generated answer's flattened indices.
const answer = readFileSync(new URL("./fixtures/reservoir.md", import.meta.url), "utf8");
const inflow = [2, 1, 7, 8, 3, 3];
function reference(release: number) {
  let storage = 0;
  let worst: string[] = [];
  for (let first = 0; first < 6; first++) {
    let deficit = 0;
    const labels: number[] = [];
    for (let j = first; j < first + 6; j++) {
      labels.push((j % 6) + 1);
      deficit += release - inflow[j % 6]!;
      if (deficit > storage) {
        storage = deficit;
        worst = [];
      }
      if (deficit === storage) worst.push(labels.join(" → "));
    }
  }
  return { storage, worst };
}

it("links a late reservoir figure and preserves cyclic storage and tied intervals in all 42 settings", () => {
  const [curve, storage] = compileAnswerText(answer, "trial").flatMap((p) =>
    p.type === "data-answer-ui" ? [p.data] : [],
  );
  if (!curve || !storage) throw new Error("Expected two figures");
  const sessions = new AnswerSessions();
  const controls = sessions.forRegion("answer", curve.regionId, curve.stateGroup);
  const initial = controls.render(curve)!;
  expect(initial).toHaveLength(4);
  controls.dispatch(initial[0]!.id, 2);
  const result = sessions.forRegion("answer", storage.regionId, storage.stateGroup);
  for (let release = 2; release <= 5; release += 0.5) {
    if (release !== 2) controls.dispatch(initial[0]!.id, release);
    const { storage: required, worst } = reference(release);
    for (let start = 0; start < 6; start++) {
      controls.dispatch(initial[1]!.id, start);
      const plot = controls.render(curve)!;
      const summary = result.render(storage)!;
      const rotated = inflow.slice(start).concat(inflow.slice(0, start));
      const points = plot[2]!.props.points as number[][];
      let net = 0;
      const boundaries = [[0, 0]];
      for (const v of rotated) boundaries.push([boundaries.length, (net += v - release)]);
      expect(points.filter(([x]) => Number.isInteger(x))).toEqual(boundaries);
      expect(plot[3]!.props.value).toBe(net);
      expect(summary[1]!.props.values).toEqual(rotated.map((v) => Math.max(0, release - v)));
      if (net < 0) {
        expect(summary[2]!.props.value).toBe("No finite storage works");
        expect(summary).toHaveLength(3);
      } else {
        expect(summary[2]!.props.value).toBe(required);
        expect(summary[3]!.props.value).toBe("Worst shortfall intervals: " + worst.join(" / "));
      }
    }
  }
});
