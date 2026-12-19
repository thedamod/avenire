import type { AnswerUI } from "@avenire/contracts";
import type { UIMessageChunk } from "ai";
import { expect, it } from "vite-plus/test";
import { AnswerSession, type RenderNode } from "../../../client-runtime/src/answer-ui.ts";
import { compileAnswerText, createAnswerUIStream } from "./stream.ts";

function region(logic: string, body: string) {
  return `<UI label="Study controls" fallback="Read the study notes.">
:::js
${logic}
:::
${body}
</UI>`;
}

function compiled(logic: string, body: string, id = "fixture"): AnswerUI {
  const part = compileAnswerText(region(logic, body), id).find(
    (part) => part.type === "data-answer-ui",
  );
  expect(part?.data.status).toBe("ready");
  return part!.data;
}

function flatten(nodes: readonly RenderNode[]): readonly RenderNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function scenario(data: AnswerUI, session = new AnswerSession()) {
  const read = () => {
    const nodes = session.render(data);
    expect(nodes).not.toBeNull();
    return flatten(nodes!);
  };
  const node = (label: string) => {
    const match = read().find((node) => node.props.label === label);
    expect(match, label).toBeDefined();
    return match!;
  };
  return {
    read,
    props: (label: string) => node(label).props,
    change: (label: string, value?: boolean | number) => session.dispatch(node(label).id, value),
  };
}

it("applies an early projectile interaction to a later curve and source", async () => {
  const prefix = region(
    `const [angle, setAngle] = useState(30)
const vy = 20 * Math.sin(angle * Math.PI / 180)
const vx = 20 * Math.cos(angle * Math.PI / 180)
const range = 2 * vx * vy / 9.81
const peak = vy ** 2 / (2 * 9.81)`,
    '<Slider label="Angle" value={angle} min={0} max={90} onChange={setAngle} />\n<Metric label="Peak" value={peak.toFixed(2)} unit="m" />',
  ).slice(0, -5);
  const suffix =
    '<Metric label="Range" value={range.toFixed(2)} unit="m" />\n<Plot label="Trajectory" xMin={0} xMax={range} y={x * vy / vx - 9.81 * (x / vx) ** 2 / 2} />\n<Source label="Launch notes" chunkId="kinematics" />\n</UI>';
  const session = new AnswerSession();
  const chunks: UIMessageChunk[] = [
    { type: "text-start", id: "answer" },
    { type: "text-delta", id: "answer", delta: prefix },
    ...Array.from(suffix, (delta): UIMessageChunk => ({ type: "text-delta", id: "answer", delta })),
    { type: "text-end", id: "answer" },
  ];
  const source = new ReadableStream<UIMessageChunk>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
  });
  let early = false;
  let final: AnswerUI | undefined;
  for await (const part of source.pipeThrough(createAnswerUIStream("projectile"))) {
    if (part.type !== "data-answer-ui") continue;
    const data = part.data as AnswerUI;
    const view = scenario(data, session);
    if (!early) {
      expect(data.status).toBe("streaming");
      expect(view.props("Peak").value).toBe("5.10");
      view.change("Angle", 60);
      early = true;
    }
    final = data;
  }
  expect(final?.status).toBe("ready");
  const view = scenario(final!, session);
  expect(view.props("Angle").value).toBe(60);
  expect(view.props("Peak").value).toBe("15.29");
  expect(view.props("Range").value).toBe("35.31");
  const points = view.props("Trajectory").points as [number, number][];
  expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(15.29, 2);
  expect(points.at(-1)?.[1]).toBeCloseTo(0);
  expect(view.read().filter((node) => node.props.chunkId === "kinematics")).toHaveLength(1);
  expect(scenario(final!).props("Angle").value).toBe(30);
});

it("steps through a six-beat three-against-two rhythm and wraps", () => {
  const data = compiled(
    "const [beat, setBeat] = useState(0)",
    `
<Playback label="Step" intervalMs={500} onClick={() => setBeat((beat) => (beat + 1) % 6)} />
<Metric label="Beat" value={beat} />
<Metric label="Left" value={beat % 2 === 0 ? "Play" : "Rest"} />
<Metric label="Right" value={beat % 3 === 0 ? "Play" : "Rest"} />`,
  );
  const view = scenario(data);
  const events = Array.from({ length: 6 }, (_, beat) => {
    expect(view.props("Beat").value).toBe(beat);
    const event = [view.props("Left").value, view.props("Right").value];
    view.change("Step");
    return event;
  });
  expect(events).toEqual([
    ["Play", "Play"],
    ["Rest", "Rest"],
    ["Play", "Rest"],
    ["Rest", "Play"],
    ["Play", "Rest"],
    ["Rest", "Rest"],
  ]);
  expect(view.props("Beat").value).toBe(0);
});

it("scales a recipe with fractional and integral multipliers", () => {
  const data = compiled(
    "const [servings, setServings] = useState(4)",
    `
<Slider label="Servings" min={1} max={12} value={servings} onChange={setServings} />
<Row>
  <Metric label="Flour" value={(250 * servings / 4).toFixed(0)} unit="g" />
  <Metric label="Milk" value={(1.5 * servings / 4).toFixed(2)} unit="cups" />
</Row>`,
  );
  const view = scenario(data);
  view.change("Servings", 3);
  expect(view.props("Flour")).toMatchObject({ value: "188", unit: "g" });
  expect(view.props("Milk")).toMatchObject({ value: "1.13", unit: "cups" });
  view.change("Servings", 8);
  expect(view.props("Flour").value).toBe("500");
  expect(view.props("Milk").value).toBe("3.00");
});

it("switches run selection and preserves the comparison against the baseline", () => {
  const data = compiled(
    `const [run, setRun] = useState(0)
const times = [29, 27.5, 25]`,
    `
<Tabs label="Runs" options={["Mon", "Wed", "Fri"]} value={run} onChange={setRun} />
<Metric label="Time" value={times[run]} unit="min" />
<Metric label="Faster" value={times[0] - times[run]} unit="min" />
<BarChart label="Run history" value={run} onChange={setRun} values={times} labels={["Mon", "Wed", "Fri"]} />`,
  );
  const view = scenario(data);
  view.change("Runs", 1);
  expect(view.props("Time").value).toBe(27.5);
  expect(view.props("Faster").value).toBe(1.5);
  view.change("Run history", 2);
  expect(view.props("Runs").value).toBe(2);
  expect(view.props("Time").value).toBe(25);
  expect(view.props("Faster").value).toBe(4);
  expect(view.props("Run history")).toMatchObject({
    values: [29, 27.5, 25],
    labels: ["Mon", "Wed", "Fri"],
  });
});

it("keeps a checked item as a later sibling arrives and isolates another region", () => {
  const logic = `const [notes, setNotes] = useState(false)
const [quiz, setQuiz] = useState(false)`;
  const early = '<Toggle label="Read notes" value={notes} onChange={setNotes} />';
  const late = `
<Toggle label="Take quiz" value={quiz} onChange={setQuiz} />
<Metric label="Completed" value={(notes ? 1 : 0) + (quiz ? 1 : 0)} />`;
  const session = new AnswerSession();
  const first = scenario(compiled(logic, early), session);
  first.change("Read notes", true);
  const view = scenario({ ...compiled(logic, early + late), revision: 1 }, session);
  expect(view.props("Read notes").value).toBe(true);
  expect(view.props("Completed").value).toBe(1);
  view.change("Take quiz", true);
  expect(view.props("Completed").value).toBe(2);
  expect(scenario(compiled(logic, early + late, "other"), session).props("Completed").value).toBe(
    0,
  );
});

it("shows only the draft selected by tabs and preserves that mode on revision", () => {
  const logic = "const [mode, setMode] = useState(0)";
  const body = `
<Tabs label="Draft" options={["Original", "Revised", "Diff"]} value={mode} onChange={setMode} />
<Text visible={mode === 0} value="Plants eat sunlight." />
<Text visible={mode === 1} value="Plants convert light into chemical energy." />
<Text visible={mode === 2} value="Removed: eat sunlight. Added: convert light into chemical energy." />`;
  const texts = (view: ReturnType<typeof scenario>) =>
    view
      .read()
      .filter((node) => node.type === "Text")
      .map((node) => node.props.value);
  const session = new AnswerSession();
  const view = scenario(compiled(logic, body), session);
  expect(texts(view)).toEqual(["Plants eat sunlight."]);
  view.change("Draft", 1);
  expect(texts(view)).toEqual(["Plants convert light into chemical energy."]);
  view.change("Draft", 2);
  expect(texts(view)).toEqual([
    "Removed: eat sunlight. Added: convert light into chemical energy.",
  ]);
  const updated = scenario(
    { ...compiled(logic, body + '\n<Text value="Revision notes" />'), revision: 1 },
    session,
  );
  expect(updated.props("Draft").value).toBe(2);
  expect(texts(updated)).toEqual([
    "Removed: eat sunlight. Added: convert light into chemical energy.",
    "Revision notes",
  ]);
});

it("leaves fallback prose for unsupported expressions", () => {
  const data = compiled("const answer = missing(3)", "<Text value={answer} />");
  expect(new AnswerSession().render(data)).toBeNull();
  expect(data.fallback).toBe("Read the study notes.");
});

it("moves both study clocks across midnight and a fixed offset transition", () => {
  const data = compiled(
    `const [utc, setUtc] = useState(22)
const first = (utc + 24 - 5 + (utc >= 7 ? 1 : 0)) % 24
const second = (utc + 9) % 24
const overlap = first >= 8 && first < 23 && second >= 8 && second < 23`,
    `
<Slider label="UTC hour" min={0} max={23} value={utc} onChange={setUtc} />
<Metric label="First clock" value={first} />
<Metric label="Second clock" value={second} />
<Metric label="Overlap" value={overlap ? "Awake" : "Unavailable"} />`,
  );
  const view = scenario(data);
  expect(view.props("First clock").value).toBe(18);
  expect(view.props("Second clock").value).toBe(7);
  view.change("UTC hour", 0);
  expect(view.props("First clock").value).toBe(19);
  expect(view.props("Second clock").value).toBe(9);
  expect(view.props("Overlap").value).toBe("Awake");
  view.change("UTC hour", 6);
  expect(view.props("First clock").value).toBe(1);
  view.change("UTC hour", 7);
  expect(view.props("First clock").value).toBe(3);
  expect(view.props("Overlap").value).toBe("Unavailable");
});

it("updates a star-trail drawing and its exposure label from the same control", () => {
  const data = compiled(
    `const [hours, setHours] = useState(2)
const angle = hours * Math.PI / 12
const x = (100 + 60 * Math.cos(angle)).toFixed(2)
const y = (100 + 60 * Math.sin(angle)).toFixed(2)`,
    `
<Slider label="Hours" min={1} max={6} value={hours} onChange={setHours} />
<Metric label="Exposure" value={hours} unit="h" />
<Diagram label="Sky view" width={200} height={200}>
  <Circle cx={100} cy={100} r={3} />
  <Path d={"M 160 100 A 60 60 0 0 1 " + x + " " + y} />
</Diagram>`,
  );
  const view = scenario(data);
  const arc = () => view.read().find((node) => node.type === "Path")?.props.d;
  expect(arc()).toBe("M 160 100 A 60 60 0 0 1 151.96 130.00");
  view.change("Hours", 6);
  expect(view.props("Exposure")).toMatchObject({ value: 6, unit: "h" });
  expect(arc()).toBe("M 160 100 A 60 60 0 0 1 100.00 160.00");
});

it("applies one units switch to both aligned experiment measurements", () => {
  const data = compiled(
    `const [inches, setInches] = useState(false)
const ratio = inches ? 1 / 2.54 : 1
const unit = inches ? "in" : "cm"`,
    `
<Toggle label="Use inches" value={inches} onChange={setInches} />
<Row>
  <Metric label="Run A" value={(12.7 * ratio).toFixed(1)} unit={unit} />
  <Metric label="Run B" value={(25.4 * ratio).toFixed(1)} unit={unit} />
</Row>`,
  );
  const view = scenario(data);
  expect(view.props("Run A")).toMatchObject({ value: "12.7", unit: "cm" });
  expect(view.props("Run B")).toMatchObject({ value: "25.4", unit: "cm" });
  view.change("Use inches", true);
  expect(view.props("Run A")).toMatchObject({ value: "5.0", unit: "in" });
  expect(view.props("Run B")).toMatchObject({ value: "10.0", unit: "in" });
});
