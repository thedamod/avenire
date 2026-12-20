---
name: chart
description: Draw correct, restrained hand-written SVG charts for comparisons, trends, distributions, and relationships.
---

# Chart

When the system provides native UI tags, prefer a native Plot for a function, BarChart for a short series, and Chart for multiple lines, scatter data or a heatmap. Use a Table for the values and explicit units for each axis. Bind chart selection to a shared local value to explain a chosen point. For example, use a two-number state named selection with this chart.

```jsx
<Chart kind="scatter" label="Observed displacement" series={[[[0,0],[1,4],[2,9]]]} labels={["Trial A"]} xLabel="Time (s)" yLabel="Distance (m)" value={selection} onChange={setSelection} />
```

## Comparing values while dragging

When the learner is comparing amplitudes, use a shared scale that covers the full control range. In this two-tone signal the fundamental has amplitude 1 and the second harmonic contributes at most 0.5 in either direction. Bounds of ±1.5 keep the same vertical ruler even when the second harmonic vanishes.

```jsx
<UI label="Second harmonic" fallback="With zero second harmonic, the signal is a single sine wave of amplitude 1.">
:::js
const [gain, setGain] = useState(0)
:::
<Slider label="Second harmonic gain" min={-0.5} max={0.5} step={0.01} value={gain} onChange={setGain} />
<Plot label="Combined signal" xMin={0} xMax={1} yMin={-1.5} yMax={1.5} xLabel="Time (periods)" yLabel="Amplitude" y={Math.sin(2*Math.PI*x) + gain*Math.sin(4*Math.PI*x)} />
</UI>
```

If the range is unknown or the learner requests zoom, let the scale change inside a fixed plot rectangle. Keep all relevant data visible and label the new scale.

## Custom HTML widgets

Size SVG `viewBox`, canvas dimensions and axis margins from the container and the widest expected formatted ticks. Recomputing margins from the current labels makes the whole chart jump as a tick changes from `1` to `−0.765`. On a narrow screen use fewer ticks or shorter labels and retain exact values in the readout or table.

Use a plain chart for data questions, comparisons, and trends. For how/why concept explanations, use `explainer` to choose a direct model, mechanism or analogy. Use hand-written SVG and embedded computed JSON, with no chart library. Call `get_page_context`, load `style`, preview with `preview_widget`, then `render_widget`. Start from a question, identify the relevant fields and units, and do not invent observations.

| Question | Marks and scale |
| --- | --- |
| One value per category | Bar from zero; sort only if order is not meaningful |
| v1 versus v2 or several cohorts | Grouped bars with shared zero baseline; annotate delta in units and percent (if baseline nonzero) |
| Values over time | Line with true ordered dates and gaps for missing values; use area only when zero baseline and magnitude matter |
| Relation between two measures | Scatter; optional fit line using `linearRegression` from `kit-api`; say what was fitted, never imply causation |
| Frequency distribution | Histogram of equal-width bins; show count or density and bin width |
| Several comparable subgroups | Small multiples with the **same scale** and axes, unless clearly labelled otherwise |

For a numeric axis, compute a “nice” step from `10^floor(log10(range/targetTicks)) × {1,2,5,10}`. Round domain outward; include zero for bars and area. Map y with `bottom - (value - min)/(max - min) * plotHeight`; guard equal min/max. Render 3–6 ticks with units and localized formatting (`Intl.NumberFormat`). Keep date spacing proportional to time unless the data are categories. Never silently connect across nulls or truncate an axis to dramatize a change. Use sufficient margins for tick labels, then measure the narrow preview.

Use neutral ink `--figure-hi`, `--figure-mid`, `--figure-lo` for ordinary series; reserve `--figure-red/green/blue` for real signals. Widget aliases `--chart-1..6` follow those tones. Use `--stroke-regular` for data lines, `--stroke-hairline` and `--figure-leader` for axes and rules, `--figure-label` and `--figure-label-size` for ticks, and `--figure-frame` for the card. No gradient is needed for ordinary charts. Label each line directly at its end when possible; use a legend for crowded lines or grouped bars. Pair colour with text, point shape, or dash. Annotate the one comparison or inflection that answers the question; keep annotation lines thin. Include a short caption or accessible table with precise values. Explain the takeaway in chat prose, with denominator and uncertainty if relevant.

## Data workflow

Use the user's supplied numbers, search/read tools for cited sources, or the sandbox for CSV/XLSX. In the sandbox, inspect columns and missing values with pandas, parse dates and numeric fields explicitly, compute aggregates there, and print compact JSON. Embed that JSON literal in the HTML; never use `fetch` in the widget. See `chart-from-spreadsheet` for a complete example. If there are many thousands of marks, if the user needs a static export, or if frame-by-frame animation is the point, draw with matplotlib and `publish_asset` instead; keep the same colours and thin-line rules. Use SVG for normal interactive, small to medium data.

```js
const rows = [
  { label: "v1", value: 24 },
  { label: "v2", value: 31 },
];
const max = Math.max(0, ...rows.map((r) => r.value));
const y = (v) => 170 - (130 * v) / (max || 1);
const bars = rows
  .map(
    (r, i) =>
      `<rect x="${60 + i * 110}" y="${y(r.value)}" width="54" height="${170 - y(r.value)}" fill="var(--chart-${i + 1})"/>`,
  )
  .join("");
document.querySelector("svg").insertAdjacentHTML("beforeend", bars);
```

For untrusted labels, build text nodes with DOM APIs or escape HTML before `innerHTML`.

## Mark recipes

After computing `x(value)` and `y(value)` from a shared plot box, use these compact SVG patterns. Keep marks in data order; create text through `textContent` if labels come from outside data. `H` is the zero baseline and `W` is a category band's width.

```js
const bar = (x0, v, W, H, y) =>
  `<rect x="${x0}" y="${y(v)}" width="${W}" height="${H - y(v)}" fill="var(--chart-1)"/>`;
const grouped = (x0, values, W, H, y) =>
  values
    .map(
      (v, i) =>
        `<rect x="${x0 + (i * W) / values.length}" y="${y(v)}" width="${W / values.length - 2}" height="${H - y(v)}" fill="var(--chart-${i + 1})"/>`,
    )
    .join("");
const line = (points, x, y) =>
  `<path d="${points.map((p, i) => `${i ? "L" : "M"}${x(p)} ${y(p)}`).join(" ")}" fill="none" stroke="var(--chart-1)" stroke-width="var(--stroke-regular)"/>`;
const area = (points, x, y, H) =>
  `<path d="${linePath(points, x, y)} L${x(points.at(-1))} ${H} L${x(points[0])} ${H}Z" fill="var(--chart-1)" opacity=".16"/>`;
const linePath = (points, x, y) =>
  points.map((p, i) => `${i ? "L" : "M"}${x(p)} ${y(p)}`).join(" ");
```

For scatter, draw one `<circle>` per valid `(x,y)` observation and use `linearRegression(xs,ys)` for an optional fit line from `fit.intercept + fit.slope*x`; show `fit.r2` and label the line “least squares fit.” For a histogram, use `histogram(values,bins,min,max)` from `/kits/math.js`, then draw `counts[i]` as touching bars between `edges[i]` and `edges[i+1]` (or divide by `count * binWidth` for density). For small multiples, call the same chart rendering function on each subgroup with one shared numeric domain and the same tick step; title each panel. These recipes use no data smoothing. A line chart with gaps should split into separate paths, not join across missing rows.

## Chart layout

Draw directly on --figure-page without a surrounding box, figure number, filename or title bar. Place hints and live values below the plot, followed by a legend and concise caption. Use 0.6px construction strokes and calm --figure-ease motion. Charts keep units/tick labels in their plot; simulations use one model for readout and motion. Use kit plateHtml if working in Node. Keep it responsive at 390px, fix preview errors before delivery, and deliver built files by path.
