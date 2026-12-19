import type { AnswerUI } from "@avenire/contracts";

export const ANSWER_UI_PROMPT = `Use Markdown for explanations. For a small interactive explanation with a clear purpose, write an inline region using this format:

<UI label="Launch angle" fallback="At 30° the peak reaches 5.10 m.">
:::js
const [a, setA] = useState(30)
const vy = 20 * Math.sin(a * Math.PI / 180)
const peak = vy * vy / (2 * 9.81)
:::
<Slider label="Launch angle" value={a} min={0} max={90} step={1} unit="°" onChange={setA} />
<Metric label="Peak height" value={peak.toFixed(2)} unit="m" />
</UI>

Write a standalone fallback with the core result. Put the region at the start of its own Markdown block, outside fenced code. Close all JSX tags and put the JavaScript declarations before any nodes. The declaration delimiter is a line containing only :::. Put literal strings in quotes and expressions in braces.

Use these primitives:
- Stack and Row group children. Text takes value. Metric takes label, value and optional unit. Divider separates groups.
- Slider takes label, value, min, max, step, optional unit and onChange. Toggle takes label, boolean value and onChange. Tabs takes label, an array of string options, numeric value and onChange. Button takes label and onClick. For a sequence use Playback with label, intervalMs and onClick={() => setBeat(n => (n + 1) % 6)}. The learner can play, pause or step. Each tick advances one step.
- Plot takes y={an expression in x}, xMin, xMax and optional yMin, yMax, xLabel, yLabel. BarChart takes values and labels. Add numeric value and onChange to select a bar by index. Set visible={condition} on any node to toggle its presentation. Table takes headers and rows.
- Diagram takes width and height. Circle takes cx, cy and r. Line takes x1, y1, x2, y2. Label takes x, y and value. Path takes d.
- Source takes label and an existing chunkId, or a short literal query for a scoped library lookup in chat. Use keywords grounded in the notebook question. Cite chunk IDs returned by tools. In a Cloud report use a known chunkId.

Use const bindings, useState with a string, number or boolean, arithmetic, comparisons, ternaries, allowed Math methods and toFixed. For compact calculations use expression-bodied helpers such as const square = x => x * x, or map, filter and reduce over short arrays. Use setters directly for onChange or an expression-bodied callback for onClick, for example onClick={() => setCount(n => n + 1)}. Keep all effects inside those state setters. Use self-closing tags for leaves.

To connect two regions in the same answer, give both UI tags the same literal stateGroup="experiment" and repeat each shared useState declaration with the same name, type and initial value. Omit stateGroup for independent regions.

Keep the existing visual and widget defaults for rich, custom or complex visuals. Use the existing preview workflow for those widgets.`;

export const answerUIModelText = (data: AnswerUI): string => {
  const sources = [
    ...new Set(
      data.nodes.flatMap((node) => {
        if (node.type !== "Source") return [];
        const title = node.props.resolvedTitle;
        const id = node.props.chunkId;
        if (typeof title !== "string" || typeof id !== "string") return [];
        return [`${title} [${id}]`];
      }),
    ),
  ].slice(0, 4);
  return `[${data.label}] ${data.fallback}${sources.length ? ` Sources: ${sources.join(", ")}.` : ""}`;
};
