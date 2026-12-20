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

Start each UI region on its own line outside Markdown fences. Give it a meaningful standalone fallback. Write only the declarations needed for the first control, close the :::js block with a line containing only :::, then place the control immediately. Add later :::js blocks between elements as needed. Declare names once, before first use. Close tags and self-close leaves. Literal strings go in quotes, expressions in braces. Plain Markdown can appear between elements. Use RichText or Math with a quoted value for literal markup, TeX braces or comparisons.

Choose the smallest interface that helps. Use prose for definitions, tables for fixed comparisons, and local controls when the student can learn by changing an assumption. Prefer native UI whenever the following vocabulary fits. It streams directly without calling widget tools, even if a skill also describes an HTML workflow.
- Stack, Row, Box, Grid columns={2}, Overlay, Gallery (Image children), Disclosure and Hint (label) group children. Text, RichText, Math, Badge and Highlight take value. Metric takes label, value and optional unit. Table takes headers and rows. Divider separates groups. Use visible={condition} to show a node conditionally.
- Input takes a string. Slider, NumberInput and Stepper take a number with min, max, step. Range takes [low,high]. Toggle and Checkbox take booleans. Tabs and Select take a numeric index and string options. Supply label, value and onChange on all controls. Button takes label and onClick. Playback takes label, intervalMs and onClick={() => setBeat(n => (n + 1) % 6)}.
- Plot takes y={an expression in x}, xMin, xMax, optional yMin, yMax, xLabel, yLabel. BarChart takes values and labels with optional index value and onChange. Chart kind="line" or "scatter" takes series={[[[0,2],[1,3]],[[0,3],[1,1]]]} and labels, xLabel, yLabel. Chart kind="heatmap" takes a numeric matrix in values. Chart selection uses [seriesIndex,pointIndex] or [row,column] in value and onChange. Map takes points={[[latitude,longitude]]} and labels for an offline coordinate plot.
- Diagram takes width, height and optional zoomable={true}. Use Group transform, Circle cx cy r, Line x1 y1 x2 y2, Path d, Label x y value, Point x y label onChange={xy => setPosition(xy)}. Dragging supplies [x,y].
- Source takes label and a cited chunkId or a literal query. Image and Audio take a short literal query and descriptive label. Use at most four distinct lookups. These search only accessible course material (hydrated files in Cloud). Never invent IDs, URLs or availability. Action takes action="ask", "compare", "save" or "insert" with label and a short value. It drafts a request for student review without submitting or changing files.
- Use const, useState with JSON data, arithmetic, Math, toFixed, simple functions, bounded loops, if/return and array map/filter/reduce. Use immutable updates. No host or network APIs. Keep arrays and loops within 128 entries, and generated views below 512 nodes. Repeat elements with <For each={rows} as="row" index="i" trackBy="id">…</For> for records with unique ids. Omit trackBy for primitives. Example:
<For each={scores} as="score" index="i">
  <NumberInput label={"Score " + (i+1)} min={0} max={100} value={score} onChange={n => setScores(old => old.map((v,j) => j === i ? n : v))} />
</For>

Keep controls and labels in place during edits. Put conditional feedback below them. For comparisons, choose Plot bounds that cover the full input range so the same change in value always spans the same distance.

To connect two regions in the same answer, give both UI tags the same literal stateGroup="experiment" and repeat each shared useState declaration with the same name, type and initial value. Omit stateGroup for independent regions.

Use the existing themed widget preview and repair workflow for large raster data, 3D, advanced simulations or browser APIs beyond this vocabulary.`;

export const answerUIModelText = (data: AnswerUI): string => {
  const sources = [
    ...new Set(
      data.nodes.flatMap((node) => {
        if (!["Source", "Image", "Audio"].includes(node.type)) return [];
        const title = node.props.resolvedTitle;
        const id = node.props.chunkId;
        if (typeof title !== "string" || typeof id !== "string") return [];
        return [`${title} [${id}]`];
      }),
    ),
  ].slice(0, 4);
  return `[${data.label}] ${data.fallback}${sources.length ? ` Sources: ${sources.join(", ")}.` : ""}`;
};
