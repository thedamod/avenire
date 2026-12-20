import type { AnswerUI } from "@avenire/contracts";
import { expect, it } from "vite-plus/test";
import { AnswerSession, AnswerSessions, plotTicks, sliderReading } from "./answer-ui.ts";

const expr = (source: string) => ({ expr: source });

const launch: AnswerUI = {
  version: 1,
  regionId: "launch",
  revision: 1,
  status: "streaming",
  label: "Launch angle",
  fallback: "At 30° the peak is 5.10 m.",
  js: "const [angle, setAngle] = useState(30); const vy = 20 * Math.sin(angle * Math.PI / 180); const peak = vy ** 2 / (2 * 9.81);",
  nodes: [
    {
      id: "angle",
      parent: null,
      type: "Slider",
      props: { value: expr("angle"), onChange: expr("setAngle") },
    },
    { id: "peak", parent: null, type: "Text", props: { value: expr("peak.toFixed(2) + ' m'") } },
  ],
};

it("preserves local state as a streamed trajectory arrives", () => {
  const session = new AnswerSession();
  expect(session.render(launch)?.[1]?.props.value).toBe("5.10 m");
  session.dispatch("angle", 60);
  const ready: AnswerUI = {
    ...launch,
    revision: 2,
    status: "ready",
    nodes: [
      ...launch.nodes,
      {
        id: "trajectory",
        parent: null,
        type: "Plot",
        props: { xMin: expr("0"), xMax: expr("2"), y: expr("vy * x - 4.905 * x ** 2") },
      },
    ],
  };
  const nodes = session.render(ready);
  expect(nodes?.[0]?.props.value).toBe(60);
  expect(nodes?.[1]?.props.value).toBe("15.29 m");
  const points = nodes?.[2]?.props.points as [number, number][];
  expect(points).toHaveLength(81);
  expect(points[0]).toEqual([0, 0]);
  expect(points[40]?.[1]).toBeCloseTo(12.4155);
  expect(session.render(launch)).toBe(nodes);
});

it("applies arrow callbacks, hides subtrees and rejects incompatible input atomically", () => {
  const session = new AnswerSession();
  const data: AnswerUI = {
    ...launch,
    js: "const [count, setCount] = useState(0); const labels = ['first', 'second'];",
    nodes: [
      {
        id: "increment",
        parent: null,
        type: "Button",
        props: { onClick: expr("() => setCount(previous => previous + 1)") },
      },
      {
        id: "set",
        parent: null,
        type: "Tabs",
        props: {
          value: expr("count"),
          options: expr("labels"),
          onChange: expr("value => setCount(value)"),
        },
      },
      { id: "stack", parent: null, type: "Stack", props: { visible: expr("count === 1") } },
      { id: "result", parent: "stack", type: "Text", props: { value: expr("labels[1]") } },
    ],
  };
  expect(session.render(data)).toHaveLength(2);
  session.dispatch("increment");
  const updated = session.render(data);
  expect(updated?.[2]?.children[0]?.props.value).toBe("second");
  session.dispatch("set", "0");
  expect(session.render(data)).toBe(updated);
  session.dispatch("set", 0);
  expect(session.render(data)).toHaveLength(2);
});

it.each([
  "globalThis.fetch('https://example.com')",
  "Math.constructor.constructor('return globalThis')()",
  "[1]['constructor']",
  "(function () { while (true) {} })()",
  "Math.sqrt(-1)",
])("falls back on unsupported or invalid expressions %s", (source) => {
  const session = new AnswerSession();
  const data: AnswerUI = {
    ...launch,
    nodes: [{ id: "text", parent: null, type: "Text", props: { value: expr(source) } }],
  };
  expect(session.render(data)).toBeNull();
});

it("limits nested array expansion at render time", () => {
  const data: AnswerUI = {
    ...launch,
    js: "const a=[1,1,1,1,1,1,1,1]; const b=[a,a,a,a,a,a,a,a]; const c=[b,b,b,b,b,b,b,b]; const d=[c,c,c,c,c,c,c,c]; const e=[d,d,d,d,d,d,d,d];",
    nodes: [{ id: "table", parent: null, type: "Table", props: { rows: expr("e") } }],
  };
  expect(new AnswerSession().render(data)).toBeNull();
});

it("evaluates lexical helpers and bounded chart collection transforms after a drag", () => {
  const session = new AnswerSession();
  const data: AnswerUI = {
    ...launch,
    js: `
      const [factor, setFactor] = useState(2);
      const scale = value => value * factor;
      const values = [1, 3, 5].filter(value => value >= 3).map(scale);
      const sum = values.reduce((total, item) => total + item, 0);
    `,
    nodes: [
      {
        id: "slider",
        parent: null,
        type: "Slider",
        props: { value: expr("factor"), onChange: expr("setFactor") },
      },
      {
        id: "bars",
        parent: null,
        type: "BarChart",
        props: { values: expr("values"), labels: expr("['B', 'C']") },
      },
      { id: "total", parent: null, type: "Metric", props: { value: expr("sum") } },
    ],
  };
  expect(session.render(data)?.[1]?.props.values).toEqual([6, 10]);
  session.dispatch("slider", 4);
  expect(session.render(data)?.[2]?.props.value).toBe(32);
});

it.each([
  "const recur = n => recur(n); const value = recur(1);",
  "const indirect = n => next(n); const next = n => indirect(n); const value = next(1);",
  "const read = n => globalThis.location; const value = [1].map(read);",
  "const value = [1].map.constructor('return globalThis')();",
  "const value = [1].map(x => x).push(2);",
  "const value = [1].reduce((a, n) => a + n);",
  "const value = [1,2,3,4,5,6,7,8,9,10]; const expensive = value.map(a => value.map(b => value.map(c => value.map(d => a*b*c*d))));",
])("rejects recursion, unsafe callbacks or overbudget work for %s", (js) => {
  const data: AnswerUI = {
    ...launch,
    js,
    nodes: [{ id: "text", parent: null, type: "Text", props: { value: expr("value") } }],
  };
  expect(new AnswerSession().render(data)).toBeNull();
});

it("limits numeric array spread to bounded variadic Math calls", () => {
  const run = (value: string) =>
    new AnswerSession().render({
      ...launch,
      js: "const samples = [3, -4];",
      nodes: [{ id: "sample", type: "Metric", parent: null, props: { value: expr(value) } }],
    });
  expect(run("Math.min(0, ...samples)")?.[0]?.props.value).toBe(-4);
  expect(run("Math.hypot(...samples)")?.[0]?.props.value).toBe(5);
  for (const value of [
    "Math.min(...3)",
    "Math.max(...['5'])",
    "Math.sin(...samples)",
    "Math.max(...[samples])",
    "Math.max(...[1,2], ...[" + "1,".repeat(128) + "], ...[" + "2,".repeat(128) + "])",
  ])
    expect(run(value)).toBeNull();
});

it("labels seasonal boundaries, constant axes and slider units", () => {
  expect(plotTicks(0, 6)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(plotTicks(0, 0)).toEqual([0]);
  expect(plotTicks(0, 44)).toEqual([0, 11, 22, 33, 44]);
  expect(sliderReading("4", "million m³")).toBe("4 million m³");
  expect(sliderReading("30", "°")).toBe("30°");
});

it("runs bounded block helpers and commits callback updates as one edit", () => {
  const sessions = new AnswerSessions();
  const edits: string[] = [];
  const unsubscribe = sessions.onEdit(() => edits.push(sessions.dump()));
  const session = sessions.forRegion("message", "launch");
  const data: AnswerUI = {
    ...launch,
    js: `
      const [range, setRange] = useState([0, 1]);
      const [total, setTotal] = useState(0);
      function sum(values) {
        let result = 0;
        for (const number of values) { result += number; }
        for (let i = 0; i < values.length; i++) { result += values[i]; }
        return result;
      }
      ;
      function change(values) {
        if (values[0] < 0) return;
        setRange(values);
        setTotal(sum(values));
        if (values[0] === 5) setTotal('invalid');
      }
    `,
    nodes: [
      {
        id: "control",
        type: "Range",
        parent: null,
        props: { value: expr("range"), onChange: expr("change") },
      },
      { id: "total", type: "Metric", parent: null, props: { value: expr("total") } },
    ],
  };
  expect(session.render(data)?.[1]?.props.value).toBe(0);
  session.dispatch("control", [2, 3]);
  const updated = session.render(data);
  expect(updated?.[0]?.props.value).toEqual([2, 3]);
  expect(updated?.[1]?.props.value).toBe(10);
  expect(edits).toHaveLength(1);
  session.dispatch("control", [5, 6]);
  session.dispatch("control", [-1, 3]);
  expect(session.render(data)).toBe(updated);
  expect(edits).toHaveLength(1);
  unsubscribe();
  session.dispatch("control", [3, 4]);
  expect(edits).toHaveLength(1);
});

it("expands nested lists with scoped handlers and retains moved render nodes", () => {
  const session = new AnswerSession();
  const data: AnswerUI = {
    ...launch,
    js: `
      const [rows, setRows] = useState([
        { id: 'a', cells: ['A'] },
        { id: 'b', cells: ['B'] },
      ]);
      const [selection, setSelection] = useState({ text: '' });
    `,
    nodes: [
      {
        id: "outer",
        type: "For",
        parent: null,
        props: { each: expr("rows"), as: "row", trackBy: "id" },
      },
      {
        id: "inner",
        type: "For",
        parent: "outer",
        props: { each: expr("row.cells"), as: "cell", index: "i" },
      },
      {
        id: "pick",
        type: "Button",
        parent: "inner",
        props: {
          label: expr("cell.trim().toLowerCase()"),
          onClick: expr("() => setSelection(current => ({...current, text: row.id + cell + i}))"),
        },
      },
      {
        id: "swap",
        type: "Button",
        parent: null,
        props: { onClick: expr("() => setRows(current => [current[1], current[0]])") },
      },
      { id: "selection", type: "Text", parent: null, props: { value: expr("selection.text") } },
    ],
  };
  const initial = session.render(data)!;
  expect(initial).toHaveLength(4);
  session.dispatch("swap");
  const swapped = session.render(data)!;
  expect(swapped[0]).toBe(initial[1]);
  expect(swapped[1]).toBe(initial[0]);
  expect(swapped[2]).toBe(initial[2]);
  session.dispatch(swapped[0]!.id);
  const selected = session.render(data)!;
  expect(selected[3]?.props.value).toBe("bB0");
  expect(selected[0]).toBe(swapped[0]);
});

it("persists edited local and grouped state, and updates mounted regions when restored", () => {
  const sessions = new AnswerSessions();
  const group = sessions.forRegion("message", "launch", "trial");
  const linked = sessions.forRegion("message", "other", "trial");
  const local = sessions.forRegion("message", "launch");
  const linkedData = { ...launch, regionId: "other" };
  group.render(launch);
  linked.render(linkedData);
  local.render(launch);
  expect(JSON.parse(sessions.dump())).toEqual([1, []]);
  group.dispatch("angle", 42);
  local.dispatch("angle", 12);
  expect(linked.render(linkedData)?.[0]?.props.value).toBe(42);

  const fresh = new AnswerSessions();
  const mounted = fresh.forRegion("message", "other", "trial");
  mounted.render(linkedData);
  let notifications = 0;
  mounted.subscribe(() => {
    notifications++;
  });
  fresh.onEdit(() => {
    throw new Error("Restore should not publish edits");
  });
  fresh.restore(sessions.dump());
  expect(notifications).toBe(1);
  expect(mounted.render(linkedData)?.[0]?.props.value).toBe(42);
  expect(fresh.forRegion("message", "launch").render(launch)?.[0]?.props.value).toBe(12);
  expect(fresh.forRegion("other message", "launch").render(launch)?.[0]?.props.value).toBe(30);
  expect(
    fresh.forRegion("message", "launch").render({
      ...launch,
      revision: 2,
      js: "const [angle, setAngle] = useState('new');",
      nodes: [launch.nodes[0]!],
    })?.[0]?.props.value,
  ).toBe("new");
});

it("rejects overlong classic loops and duplicate list keys", () => {
  const data: AnswerUI = {
    ...launch,
    js: "function spin() { for (let i = 0; i >= 0; i++) { ; } return 1; } const value = spin();",
    nodes: [{ id: "value", type: "Text", parent: null, props: { value: expr("value") } }],
  };
  expect(new AnswerSession().render(data)).toBeNull();
  expect(
    new AnswerSession().render({
      ...launch,
      nodes: [
        {
          id: "list",
          type: "For",
          parent: null,
          props: { each: expr("[{ id: 1 }, { id: 1 }]"), as: "item", trackBy: "id" },
        },
      ],
    }),
  ).toBeNull();
});
