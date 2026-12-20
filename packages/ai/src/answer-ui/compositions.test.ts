import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { AnswerSessions, type RenderNode } from "../../../client-runtime/src/answer-ui.ts";
import { loadSkills } from "../skills/index.ts";
import { compileAnswerText } from "./stream.ts";

function* walk(nodes: readonly RenderNode[]): Generator<RenderNode> {
  for (const node of nodes) {
    yield node;
    yield* walk(node.children);
  }
}

function load(name: string, sessions = new AnswerSessions()) {
  const markdown = readFileSync(new URL(`./fixtures/${name}.md`, import.meta.url), "utf8");
  const parts = compileAnswerText(markdown, name).filter((part) => part.type === "data-answer-ui");
  expect(parts).toHaveLength(1);
  const data = parts[0]!.data;
  expect(data.status).toBe("ready");
  const session = sessions.forRegion(name, data.regionId, data.stateGroup);
  const nodes = () => {
    const rendered = session.render(data);
    if (!rendered) throw new Error(`Could not render ${name}`);
    return [...walk(rendered)];
  };
  const get = (label: string) => {
    const node = nodes().find((child) => child.props.label === label);
    if (!node) throw new Error(`Missing ${label} in ${name}`);
    return node;
  };
  const dispatch = (label: string, value?: number | number[]) =>
    session.dispatch(get(label).id, value);
  return { nodes, get, dispatch, sessions };
}

it("keeps a common scale across every gain in the chart skill's harmonic example", () => {
  // Exercise the exact example Ruth receives, including the generated skill bundle.
  const example = loadSkills(["chart"]).match(/<UI label="Second harmonic"[\s\S]*?<\/UI>/u)?.[0];
  expect(example).toBeDefined();
  const [part] = compileAnswerText(example!, "chart-skill");
  if (part?.type !== "data-answer-ui") throw new Error("Expected an interactive chart");
  const session = new AnswerSessions().forRegion("chart-skill", part.data.regionId);
  const [slider] = session.render(part.data)!;
  expect(slider).toMatchObject({ type: "Slider", props: { min: -0.5, max: 0.5, step: 0.01 } });
  for (let step = -50; step <= 50; step++) {
    const gain = step / 100;
    session.dispatch(slider!.id, gain);
    const [control, plot] = session.render(part.data)!;
    expect(control).toMatchObject({ id: slider!.id, props: { value: gain } });
    expect(plot).toMatchObject({
      type: "Plot",
      props: { xMin: 0, xMax: 1, yMin: -1.5, yMax: 1.5 },
    });
    const points = plot!.props.points as [number, number][];
    expect(points.length).toBeGreaterThan(1);
    expect(
      points.every(([x, y]) => {
        const phase = 2 * Math.PI * x;
        const expected = Math.sin(phase) + gain * Math.sin(2 * phase);
        return Math.abs(y) <= 1.5 && Math.abs(y - expected) < 1e-9;
      }),
    ).toBe(true);
  }
});

it("synthesizes the edited partials and keeps phase independent of RMS", () => {
  const { get, dispatch, sessions } = load("harmonics");
  const ids = [1, 2, 3, 5].map((order) => get(`Harmonic ${order} amplitude`).id);
  const checkWave = (amplitudes: number[], phases: number[]) => {
    const points = get("Sum over one fundamental period").props.points as [number, number][];
    expect(points.length).toBeGreaterThan(40);
    expect(points[0]?.[0]).toBe(0);
    expect(points.at(-1)?.[0]).toBe(1);
    for (const [x, y] of points) {
      const expected = [1, 2, 3, 5].reduce(
        (sum, order, i) =>
          sum + amplitudes[i]! * Math.sin(2 * Math.PI * order * x + (phases[i]! * Math.PI) / 180),
        0,
      );
      expect(y).toBeCloseTo(expected, 8);
    }
    expect(get("RMS amplitude").props.value).toBe(
      (Math.hypot(...amplitudes) / Math.sqrt(2)).toFixed(3),
    );
  };
  checkWave([1, 0, 0.33, 0.2], [0, 0, 0, 0]);
  dispatch("Harmonic 2 amplitude", 0.7);
  dispatch("Harmonic 3 phase (degrees)", 90);
  dispatch("Harmonic 5 amplitude", 0);
  checkWave([1, 0.7, 0.33, 0], [0, 0, 90, 0]);
  expect([1, 2, 3, 5].map((order) => get(`Harmonic ${order} amplitude`).id)).toEqual(ids);
  const restored = new AnswerSessions();
  restored.restore(sessions.dump());
  expect(load("harmonics", restored).get("Harmonic 3 phase (degrees)").props.value).toBe(90);
  dispatch("Reset harmonics");
  checkWave([1, 0, 0.33, 0.2], [0, 0, 0, 0]);
});

it("reduces a zero-pivot system, then undoes row operations and cell edits", () => {
  const { nodes, get, dispatch } = load("matrix");
  const matrix = () =>
    (get("Current augmented matrix").props.rows as string[][]).map((row) => row.map(Number));
  expect(nodes().some((node) => node.props.label === "Divide target by pivot")).toBe(false);
  dispatch("Source row", 0);
  expect(nodes().some((node) => node.props.label === "Swap rows")).toBe(false);
  dispatch("Source row", 1);
  dispatch("Swap rows");
  expect(matrix()).toEqual([
    [1, -1, 2, 7],
    [0, 2, 1, 5],
    [2, 1, -1, 2],
  ]);
  const add = (target: number, source: number, factor: number) => {
    dispatch("Target row", target);
    dispatch("Source row", source);
    dispatch("Source multiplier", factor);
    dispatch("Add scaled source to target");
  };
  const divide = (row: number, column: number) => {
    dispatch("Target row", row);
    dispatch("Pivot column", column);
    dispatch("Divide target by pivot");
  };
  add(2, 0, -2);
  divide(1, 1);
  add(2, 1, -3);
  divide(2, 2);
  add(1, 2, -0.5);
  add(0, 2, -2);
  add(0, 1, 1);
  expect(matrix()).toEqual([
    [1, 0, 0, 2],
    [0, 1, 0, 1],
    [0, 0, 1, 3],
  ]);
  expect(
    nodes().some((node) => node.props.value === "Solution: x = 2.000, y = 1.000, z = 3.000"),
  ).toBe(true);
  dispatch("Row 1 right-hand side", -3);
  expect(matrix()[0]).toEqual([1, 0, 0, -3]);
  dispatch("Undo last step");
  expect(matrix()[0]).toEqual([1, 0, 0, 2]);
  dispatch("Undo last step");
  expect(matrix()[0]).toEqual([1, -1, 0, 1]);
  dispatch("Reset system");
  expect(matrix()).toEqual([
    [0, 2, 1, 5],
    [1, -1, 2, 7],
    [2, 1, -1, 2],
  ]);
  expect(nodes().some((node) => node.props.label === "Undo last step")).toBe(false);
});

it("measures one or two synthetic intervals through dragging and numeric input", () => {
  const { get, dispatch } = load("ecg");
  const checkMeasurement = (elapsed: number, interval: number, rate: string) => {
    expect(get("Elapsed time").props.value).toBe(elapsed);
    expect(get("Mean interval").props.value).toBe(String(interval));
    expect(get("Simulated rate").props.value).toBe(rate);
  };
  expect(get("Three synthetic ECG beats and two time calipers").props.zoomable).toBe(true);
  dispatch("Left caliper", [120, 34]);
  dispatch("Right caliper", [320, 120]);
  expect(get("Left caliper").props.y).toBe(24);
  expect(get("Right caliper").props.y).toBe(24);
  checkMeasurement(800, 800, "75.0");
  dispatch("Right caliper (ms)", 2080);
  dispatch("Intervals spanned", 2);
  expect(get("Right caliper").props.x).toBe(520);
  expect(get("Left caliper (ms)").props.value).toBe(480);
  checkMeasurement(1600, 800, "75.0");
  dispatch("Left caliper", [700, 0]);
  expect(get("Left caliper").props.x).toBe(519);
  checkMeasurement(4, 2, "30000.0");
  dispatch("Right caliper", [200, 0]);
  expect(get("Right caliper").props.x).toBe(520);
});

it("keeps the matrix operable after its undo history fills", () => {
  const { get, dispatch, nodes } = load("matrix");
  for (let replacement = 1; replacement <= 15; replacement++) {
    dispatch("Row 1 x", replacement);
    expect(get("Row 1 x").props.value).toBe(replacement);
  }
  for (let replacement = 14; replacement >= 4; replacement--) {
    dispatch("Undo last step");
    expect(get("Row 1 x").props.value).toBe(replacement);
  }
  expect(nodes().some((node) => node.props.label === "Undo last step")).toBe(false);
});

// Untouched first attempt from a fresh Sol session with the ecology request packet.
it("matches the combinatorial richness oracle across sample sizes and empty taxa", () => {
  const { nodes, get, dispatch } = load("ecology");
  function choose(n: number, r: number) {
    if (r > n) return 0;
    let result = 1;
    for (let i = 1; i <= r; i++) result = (result * (n - i + 1)) / i;
    return result;
  }
  for (const counts of [
    [12, 6, 3, 3],
    [20, 20, 20, 20],
    [1, 0, 2, 0],
    [0, 1, 0, 0],
    [0, 0, 0, 0],
  ]) {
    counts.forEach((v, i) => dispatch("Taxon " + (i + 1) + " count", v));
    const total = counts.reduce((a, b) => a + b, 0);
    expect(get("Total available").props.value).toBe(total);
    const n = Math.min(10, total);
    for (let i = Math.min(1, n); i <= n; i++) {
      if (n > 1) dispatch("Sample size to inspect", i);
      const probabilities = counts.map((c) => 1 - choose(total - c, i) / choose(total, i));
      const expected = probabilities.reduce((a, b) => a + b, 0);
      expect(get("Sample size inspected").props.value).toBe(i);
      expect(Number(get("Expected richness at this size").props.value)).toBeCloseTo(expected, 2);
      const table = nodes().find((node) => node.type === "Table")?.props.rows as string[][];
      expect(table).toHaveLength(4);
      table.forEach((row, index) =>
        expect(Math.abs(parseFloat(row[1]!) - 100 * probabilities[index]!)).toBeLessThanOrEqual(
          0.005001,
        ),
      );
      const chart = nodes().find((node) => node.type === "Chart");
      if (n === 0) expect(chart).toBeUndefined();
      else {
        const [series] = chart?.props.series as number[][][];
        expect(series).toHaveLength(n);
        expect(series?.[i - 1]?.[1]).toBeCloseTo(expected, 8);
      }
    }
  }
});
