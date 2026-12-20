import type { AnswerUI } from "@avenire/contracts";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { AnswerSession } from "./answer-ui.ts";

const program: AnswerUI = {
  version: 1,
  regionId: "launch",
  revision: 1,
  status: "streaming",
  label: "Launch angle",
  fallback: "At 30° the peak is 5.10 m.",
  js: `
    const [angle, setAngle] = useState(30);
    const vy = 20 * Math.sin(angle * Math.PI / 180);
    const height = x => vy * x - 4.905 * x ** 2;
    const history = [0, 1, 2, 3, 4, 5, 6, 7].map(height);
  `,
  nodes: [
    {
      id: "angle",
      parent: null,
      type: "Slider",
      props: { value: { expr: "angle" }, onChange: { expr: "setAngle" } },
    },
    {
      id: "plot",
      parent: null,
      type: "Plot",
      props: { y: { expr: "height(x)" }, xMax: { expr: "4" } },
    },
    { id: "bars", parent: null, type: "BarChart", props: { values: { expr: "history" } } },
  ],
};

const revisions = program.nodes.map((_, index): AnswerUI => ({
  ...program,
  revision: index + 1,
  status: index ? "ready" : "streaming",
  nodes: program.nodes.slice(0, index + 1),
}));

// Run with: node packages/client-runtime/src/answer-ui.bench.ts
function bench(label: string, operation: () => void) {
  for (let index = 0; index < 250; index++) operation();
  const runs = 2_000;
  const started = performance.now();
  for (let index = 0; index < runs; index++) operation();
  const elapsed = performance.now() - started;
  console.log(`${label}: ${(elapsed / runs).toFixed(3)} ms/op (${runs} operations)`);
}

bench("three successive snapshots from slider to plot and bars", () => {
  const session = new AnswerSession();
  for (const revision of revisions)
    assert.equal(session.render(revision)?.length, revision.nodes.length);
});

const ready = revisions.at(-1)!;
const session = new AnswerSession();
session.render(ready);
let angle = 30;
bench("one drag event and recompute of plot and bars", () => {
  angle = (angle + 1) % 90;
  session.dispatch("angle", angle);
  assert.equal(session.render(ready)?.[0]?.props.value, angle);
});
