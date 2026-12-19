# Interactive answers

A student can move a slider as soon as its tag arrives. The chart that follows reads the current selection. The rest of the answer continues through the existing Markdown, math, citation and widget renderers.

## Authoring

Start each UI block on a new line outside code fences. Give it a short label and a standalone fallback that explains the result. Put declarations before the first element. Use a complete, self-closing tag for each control.

```jsx
<UI label="Projectile motion" fallback="At 20 m/s, a launch angle of 30° gives a 5.10 m peak.">
:::js
const [angle, setAngle] = useState(30)
const vy = 20 * Math.sin(angle * Math.PI / 180)
const vx = 20 * Math.cos(angle * Math.PI / 180)
const range = 2 * vx * vy / 9.81
:::
<Slider label="Launch angle" min={5} max={85} step={1} unit="°" value={angle} onChange={setAngle} />
<Row>
  <Metric label="Peak height" value={(vy ** 2 / 19.62).toFixed(2)} unit="m" />
  <Metric label="Range" value={range.toFixed(2)} unit="m" />
</Row>
<Plot label="Flight path" xMin={0} xMax={44} yMin={0} yMax={22}
  xLabel="Distance (m)" yLabel="Height (m)" y={x * vy / vx - 4.905 * (x / vx) ** 2} />
</UI>
```

- Use Stack, Row, Text, Divider, Metric and Table for layout. Use a boolean `visible` expression for conditional display.
- Slider, Toggle and Tabs accept `value` and `onChange`. A BarChart can use the same pair to select a bar by index. Button and Playback accept an `onClick` setter. Playback starts on request, supports stepping and pauses after one minute. The host limits ticks to one every 250–5,000 ms.
- Plot samples a function of x. Diagram accepts Circle, Path, Line and Label children. Use the existing preview and widget tools for custom HTML, WebGL or complex simulations.
- Source accepts a cited chunk ID. In chat a literal query can resolve against active material owned by the current user within the chat scope. The server deduplicates up to four lookups per response, each with a two-second deadline. Cloud reports should cite known chunks.
- Local state belongs to the current region. To link two figures, use the same literal `stateGroup="trial"` on both UI tags and repeat the matching state declarations. Edits stay within the assistant message. Selections survive list remounts while the conversation is retained and reset on a fresh load.

## Data flow and limits

The server transforms assistant text into versioned AI SDK data parts. A stable region ID and increasing revisions let a later snapshot replace an earlier one. The stored message retains the final program. Model history uses the label, fallback and resolved references. A continuation can only supply a matching pending question or approval response.

The interpreter reads a restricted syntax tree with a 32,000-unit evaluation budget. It supports constant declarations, primitive state, arithmetic, selected Math operations, pure arrow helpers and bounded collection operations. It exposes no host objects, model credentials, network, file operations or arbitrary JavaScript execution. The compiler caps a region at 32,768 source characters, 8,192 declaration characters and 128 nodes. Chat allows up to 16 interactive regions. Invalid snapshots show their fallback. A failed gesture leaves the last valid result in place.

The Cloud worker journals accepted report text, emits stable region IDs and commits the report with the terminal state. Email and the run summary use plain text. The stream endpoint only replays events.

## Compatibility and verification

Full chat clients advertise `answerUI: 1` on new turns and history requests. Compact prompts and older history readers receive text. To stop generation, set `RUTH_ANSWER_UI=false` and restart the web service and Cloud worker. Existing saved figures remain readable by capable clients. No new database columns are needed.

Run these locally from the workspace root.

```sh
pnpm exec vp test run packages/contracts/src/answer-ui.test.ts packages/ai/src/answer-ui packages/client-runtime/src/answer-ui.test.ts apps/web/src/features/chat apps/mobile/src/features/chat/thread packages/ai/src/agents/cloud-executor.test.ts packages/ai/src/agents/cloud-report.test.ts packages/ai/src/agents/ruth.test.ts packages/ui/src/widgets
node packages/ai/scripts/answer-ui/eval.ts --mock
node packages/client-runtime/src/answer-ui.bench.ts
```

The mock suite uses authored responses. The benchmark covers interpreter work in Node. Live model format selection, production latency, memory and accessibility on each platform require separate checks.

[Blind authoring trials](../packages/ai/scripts/answer-ui/README.md#blind-authoring-trials) cover a reservoir with linked figures, a radio burst diagnostic and an editable weaving draft. The latter two exercise the existing sandboxed widget path.
