import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { AnswerUI } from "@avenire/contracts";
import type { UIMessageChunk } from "ai";
import { AnswerSession, type RenderNode } from "../../../client-runtime/src/answer-ui.ts";
import { ANSWER_UI_PROMPT } from "../../src/answer-ui/projection.ts";
import { compileAnswerText, createAnswerUIStream } from "../../src/answer-ui/stream.ts";
import { cases, type StudyCase } from "./cases.ts";

interface Response {
  text: string;
  widget: boolean;
}

function* flatten(nodes: readonly RenderNode[]): Generator<RenderNode> {
  for (const node of nodes) {
    yield node;
    yield* flatten(node.children);
  }
}

function score(study: StudyCase, response: Response) {
  const parts = compileAnswerText(response.text, study.id);
  const regions = parts.flatMap((part) => (part.type === "data-answer-ui" ? [part.data] : []));
  const native = study.controlValue !== undefined;
  const route = native
    ? regions.length > 0 && !response.widget
    : study.category === "widget"
      ? response.widget && regions.length === 0
      : regions.length === 0 && !response.widget;
  const sessions = regions.map((region) => {
    const session = new AnswerSession();
    return { session, region, view: session.render(region) };
  });
  const valid =
    sessions.length > 0
      ? sessions.every(({ view, region }) => view && region.status === "ready")
      : null;
  const checks: boolean[] = [];
  if (study.expected && !native)
    checks.push(response.text.toLowerCase().includes(study.expected.toLowerCase()));
  if (study.sources) {
    const supplied = new Set(study.sources);
    const references: readonly string[] =
      response.text.match(/synthetic-comparison-\d+-\d+-[a-z]+/gu) ?? [];
    checks.push(study.sources.every((source) => references.includes(source)));
    checks.push(references.every((source) => supplied.has(source)));
  }
  if (native) {
    checks.push(
      sessions.some(({ session, region, view }) => {
        if (!view) return false;
        const control = [...flatten(view)].find(
          ({ type, props }) => type === "Slider" && props.onChange,
        );
        if (!control) return false;
        session.dispatch(control.id, study.controlValue);
        const next = session.render(region);
        if (!next) return false;
        const nodes = [...flatten(next)];
        const metricMatches = nodes.some(
          ({ type, props }) =>
            type === "Metric" && Math.abs(Number(props.value) - study.metric!) < 0.011,
        );
        const bars = study.bars;
        if (!bars) return metricMatches;
        return (
          metricMatches &&
          nodes.some(({ type, props }) => {
            const values = props.values;
            return (
              type === "BarChart" &&
              Array.isArray(values) &&
              values.length === bars.length &&
              bars.every((value, index) => values[index] === value)
            );
          })
        );
      }),
    );
  }
  return { route, valid, deterministic: checks.length ? checks.every(Boolean) : null };
}

async function streamSnapshots(text: string, width: number) {
  const chunks: UIMessageChunk[] = [{ type: "text-start", id: "mock" }];
  for (let i = 0; i < text.length; i += width) {
    chunks.push({ type: "text-delta", id: "mock", delta: text.slice(i, i + width) });
  }
  chunks.push({ type: "text-end", id: "mock" });
  const input = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const snapshots: AnswerUI[] = [];
  const reader = input.pipeThrough(createAnswerUIStream("mock")).getReader();
  for (;;) {
    // Consume in delivery order to compare successive revisions.
    // eslint-disable-next-line no-await-in-loop
    const result = await reader.read();
    if (result.done) return snapshots;
    if (result.value.type === "data-answer-ui")
      snapshots.push((result.value as { data: AnswerUI }).data);
  }
}

async function mock() {
  const expectedCounts = { prose: 30, comparison: 30, interactive: 30, novel: 15, widget: 15 };
  assert.equal(new Set(cases.map(({ id }) => id)).size, 120);
  assert.equal(new Set(cases.map(({ prompt }) => prompt)).size, 120);
  for (const [category, count] of Object.entries(expectedCounts)) {
    assert.equal(cases.filter((study) => study.category === category).length, count);
  }
  for (const study of cases) {
    const result = score(study, { text: study.mock, widget: study.category === "widget" });
    assert.ok(result.route && result.valid !== false && result.deterministic !== false, study.id);
    if (study.controlValue === undefined) continue;
    for (const width of [1, 17, study.mock.length]) {
      // Keep only one case and stream schedule in memory at a time.
      // eslint-disable-next-line no-await-in-loop
      const snapshots = await streamSnapshots(study.mock, width);
      assert.ok(snapshots.length > 0, study.id);
      const session = new AnswerSession();
      let slider: string | undefined;
      for (const [index, snapshot] of snapshots.entries()) {
        assert.equal(snapshot.regionId, snapshots[0]?.regionId);
        assert.ok(index === 0 || snapshot.revision > snapshots[index - 1]!.revision);
        const view = session.render(snapshot);
        assert.ok(view, study.id);
        const control = [...flatten(view)].find(({ type }) => type === "Slider");
        if (!control) continue;
        if (!slider) {
          slider = control.id;
          session.dispatch(slider, study.controlValue);
        }
        assert.equal(control.id, slider);
        assert.equal(
          [...flatten(session.render(snapshot)!)].find(({ id }) => id === slider)?.props.value,
          study.controlValue,
        );
      }
      assert.ok(slider);
      assert.equal(snapshots.at(-1)?.status, "ready");
    }
  }
  process.stdout.write(
    "Mock: 120/120 seeded cases pass routing and applicable deterministic checks. 45 interactive cases pass three stream splits. Widget routing uses seeded signals. No provider, real widget, or device measurements.\n",
  );
}

const { values } = parseArgs({
  options: {
    mock: { type: "boolean" },
    live: { type: "boolean" },
    suite: { type: "string" },
    model: { type: "string", multiple: true },
  },
});
const usage =
  "Use --mock, or explicitly opt in with --live --suite held-out --model <ruth-name> in an authorized environment.";
if (values.mock && !values.live) {
  await mock();
} else if (values.live && !values.mock && values.suite === "held-out" && values.model?.length) {
  const [{ generateText, jsonSchema, tool }, Effect, registry] = await Promise.all([
    import("ai"),
    import("effect/Effect"),
    import("../../src/models/index.ts"),
  ]);
  const { RUTH_MODEL_NAMES, RuthModels, RuthModelsLive } = registry;
  const names = Array.from(new Set(values.model)) as (typeof RUTH_MODEL_NAMES)[number][];
  if (names.some((name) => !RUTH_MODEL_NAMES.includes(name))) throw new Error(usage);
  const tools = {
    create_widget: tool({
      description:
        "Choose the existing complex widget route when native inline UI cannot represent the requested interaction. This scoring probe records the choice.",
      inputSchema: jsonSchema<{ summary: string }>({
        type: "object",
        properties: { summary: { type: "string" } },
        required: ["summary"],
        additionalProperties: false,
      }),
      execute: (): { selected: true } => ({ selected: true }),
    }),
  };
  const evaluation = Effect.gen(function* () {
    const models = yield* RuthModels;
    for (const name of names) {
      const reasoning = models.capabilities(name).reasoning;
      for (const study of cases) {
        for (let repeat = 1; repeat <= 3; repeat++) {
          const started = performance.now();
          const response = yield* Effect.promise(() =>
            generateText({
              model: models.languageModel(name),
              ...(reasoning ? { reasoning } : {}),
              system:
                ANSWER_UI_PROMPT +
                "\nFor complex widget composition choose the available widget route. Keep prose-only answers as prose.",
              prompt: study.prompt,
              tools,
              maxRetries: 0,
            }),
          );
          const result = score(study, {
            text: response.text,
            widget: response.toolCalls.some(({ toolName }) => toolName === "create_widget"),
          });
          process.stdout.write(
            JSON.stringify({
              model: name,
              id: study.id,
              category: study.category,
              repeat,
              ...result,
              ms: performance.now() - started,
              usage: response.usage,
            }) + "\n",
          );
        }
      }
    }
  });
  await Effect.runPromise(evaluation.pipe(Effect.provide(RuthModelsLive)));
} else {
  throw new Error(usage);
}
