# Interactive answers

A student can move a slider as soon as its tag arrives. The chart that follows reads the current selection. The rest of the answer continues through the existing Markdown, math, citation and widget renderers.

## Authoring

Start each UI block on a new line outside code fences. Give it a short label and a standalone fallback that explains the result. Declare each name once before its first use. Close the first declaration block as soon as the first control can render. Each control uses a complete, self-closing tag. Add more `:::js` blocks between elements as needed. Each block ends with a line containing only `:::`.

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

- Use Stack, Row, Grid, Box, Overlay, Divider, Disclosure and Hint for layout. Use Text, RichText, Math, Badge, Highlight, Metric and Table for content. Plain Markdown can go between elements. Put literal TeX braces and comparisons in a quoted value. Web supports KaTeX. Mobile formats a subset of math including common symbols and fractions.
- Slider, NumberInput and Stepper take a numeric `value`, Range takes a pair, Input takes text, Checkbox and Toggle take booleans, and Select and Tabs take an option index. All use `onChange`. Button and Playback take `onClick`. Playback starts on request, supports stepping and pauses after one minute. The host limits ticks to one every 250–5,000 ms.
- Use `visible={condition}` for conditional display and `<For each={rows} as="row" index="i" trackBy="id">…</For>` for records with unique IDs. Omit `trackBy` for primitives. Use immutable updates such as `onChange={n => setScores(old => old.map((v,j) => j === i ? n : v))}`.
- Plot samples a function of x. BarChart can select an index. Chart supports multiple line or scatter series and heatmaps. Selections are pairs of series and point indices or row and column indices. Map plots latitude and longitude offline without map tiles. Diagram supports transformed Group children, Circle, Path, Line, Label, draggable Point and optional pan and zoom via `zoomable={true}`. Use the existing preview and widget tools for custom HTML, WebGL or complex simulations.
- Source accepts a cited chunk ID or literal query. Image and Audio require literal queries. Gallery groups images. The server resolves at most four distinct lookups per response with two seconds per lookup. Chat searches active material owned by the student within scope. Cloud searches hydrated files. The server supplies file metadata and locations. Clients open the protected source at the matched page or time when available. A PDF match identifies a page, not a cropped figure.
- Action supports `ask`, `compare`, `save` and `insert`. It appends editable text to the composer. The student must submit it, and ordinary thread approval settings apply to subsequent changes.
- To link figures, use the same literal `stateGroup="trial"` on both UI tags and repeat matching state declarations. Edits stay within an assistant message. Progress is local to the account, thread and device. Web uses localStorage and native mobile uses SecureStore. Storage limits or clearing device data can discard progress. Saved selections are excluded from model history unless the student sends them.
- The simple answers preference asks Ruth to favor concise prose unless the student explicitly requests an interactive answer.

See [harmonic synthesis](../packages/ai/src/answer-ui/fixtures/harmonics.md), [row operations with undo](../packages/ai/src/answer-ui/fixtures/matrix.md), [synthetic signal calipers](../packages/ai/src/answer-ui/fixtures/ecg.md) and [wetland rarefaction](../packages/ai/src/answer-ui/fixtures/ecology.md) for complete examples.

## Data flow and limits

The server transforms assistant text into versioned AI SDK data parts. A stable region ID and increasing revisions let a later snapshot replace an earlier one. The stored message retains the final program. Model history uses the label, fallback and resolved references. A continuation can only supply a matching pending question or approval response.

The interpreter reads a restricted syntax tree with a 32,000-unit evaluation budget. It supports JSON state, arithmetic, selected Math operations, local functions, conditional returns, bounded loops and collection operations. Arrays and loops are limited to 128 entries or iterations, and a rendered region can expand to 512 nodes. It exposes no host objects, model credentials, network, file operations or arbitrary JavaScript execution. The compiler caps a region at 32,768 source characters, 8,192 declaration characters and 128 nodes. Chat allows up to 16 interactive regions. Invalid snapshots show their fallback. A failed gesture leaves the last valid result in place.

The Cloud worker journals accepted report text, emits stable region IDs and commits the report with the terminal state. Email and the run summary use plain text. The stream endpoint only replays events.

## Compatibility and verification

Full chat clients advertise `answerUI: 1` on new turns and history requests. Compact prompts and older history readers receive text. To stop generation, set `RUTH_ANSWER_UI=false` and restart the web service and Cloud worker. Existing saved figures remain readable by capable clients. No new database columns are needed.

Run these locally from the workspace root.

```sh
pnpm exec vp test run packages/contracts/src/answer-ui.test.ts packages/ai/src/answer-ui packages/client-runtime/src/answer-ui.test.ts packages/client-runtime/src/answer-host.test.ts apps/web/src/features/chat apps/mobile/src/features/chat/thread packages/ai/src/agents/cloud-executor.test.ts packages/ai/src/agents/cloud-report.test.ts packages/ai/src/agents/ruth.test.ts packages/ui/src/widgets
node packages/ai/scripts/answer-ui/eval.ts --mock
node packages/client-runtime/src/answer-ui.bench.ts
```

The mock suite uses authored responses. The benchmark covers interpreter work in Node. Live model format selection, production latency, memory and accessibility on each platform require separate checks.

[Blind authoring trials](../packages/ai/scripts/answer-ui/README.md#blind-authoring-trials) cover a reservoir with linked figures, a wetland sampling exercise, a radio burst diagnostic and an editable weaving draft. The latter two exercise the existing sandboxed widget path.
